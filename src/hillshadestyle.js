/*
ol-mapbox-style - Use Mapbox/MapLibre Style objects with OpenLayers
Copyright 2016-present ol-mapbox-style contributors
License: https://raw.githubusercontent.com/openlayers/ol-mapbox-style/master/LICENSE
*/

/**
 * Style expressions that shade relief on the GPU, for tile layers that render
 * with WebGPU. They compute what the `hillshade` operation in `shaders.js`
 * computes for a Raster source, for every method. Values that change with the
 * view are style variables, see {@link hillshadeVariables}.
 */

const PI = Math.PI;

/**
 * Light sources of the multidirectional method.
 * @type {number}
 */
const MAX_LIGHTS = 4;

/**
 * @param {number} xOffset Texel offset in x.
 * @param {number} yOffset Texel offset in y.
 * @param {string} encoding DEM encoding, `'mapbox'` or `'terrarium'`.
 * @return {Array} Elevation in meters.
 */
function elevation(xOffset, yOffset, encoding) {
  // Bands are normalized to 0-1.
  const red = ['band', 1, xOffset, yOffset];
  const green = ['band', 2, xOffset, yOffset];
  const blue = ['band', 3, xOffset, yOffset];
  if (encoding === 'terrarium') {
    return [
      '+',
      ['*', 255 * 256, red],
      ['*', 255, green],
      ['*', 255 / 256, blue],
      -32768,
    ];
  }
  return [
    '+',
    ['*', 255 * 256 * 256 * 0.1, red],
    ['*', 255 * 256 * 0.1, green],
    ['*', 255 * 0.1, blue],
    -10000,
  ];
}

/**
 * @param {string} name Variable name.
 * @return {Array} Expression.
 */
function v(name) {
  return ['var', name];
}

/**
 * @param {Array|number} x X.
 * @return {Array} Clamped to 0-1.
 */
function saturate(x) {
  return ['clamp', x, 0, 1];
}

/**
 * @param {Array} dzdx Derivative in x.
 * @param {Array} dzdy Derivative in y.
 * @return {Array} Aspect, like `getAspect()` in `shaders.js`.
 */
function aspectOf(dzdx, dzdy) {
  return [
    'case',
    ['!=', dzdx, 0],
    ['atan', dzdy, ['-', 0, dzdx]],
    ['case', ['>', dzdy, 0], PI / 2, -PI / 2],
  ];
}

/**
 * @param {Array} aspect Aspect.
 * @return {Array} 0 facing the light, 1 facing away.
 */
function shadeOf(aspect) {
  const val = ['%', ['+', ['/', ['+', aspect, v('azimuth')], PI], 0.5], 2];
  return ['abs', ['-', val, 1]];
}

/**
 * @param {string} name Color variable prefix.
 * @param {string} channel `R`, `G`, `B` or `A`.
 * @return {Array} Expression.
 */
function color(name, channel) {
  return v(name + channel);
}

/**
 * Mixes shadow and highlight colors of light 0.
 * @param {Array|number} shadow Shadow weight.
 * @param {Array|number} highlight Highlight weight.
 * @return {Array<Array>} Premultiplied r, g, b, a.
 */
function mix(shadow, highlight) {
  return ['R', 'G', 'B', 'A'].map((c) => [
    '+',
    ['*', color('shadow0', c), shadow],
    ['*', color('highlight0', c), highlight],
  ]);
}

/**
 * Standard (legacy) MapLibre hillshade.
 * @param {Array} dzdx Derivative in x.
 * @param {Array} dzdy Derivative in y.
 * @return {Array<Array>} Premultiplied r, g, b, a.
 */
function standardShade(dzdx, dzdy) {
  const intensity = v('exaggeration');
  const slope = [
    'atan',
    ['*', 0.625, ['sqrt', ['+', ['*', dzdx, dzdx], ['*', dzdy, dzdy]]]],
  ];
  // `slopeBase` is 1.875 - exaggeration * 1.75, `slopeScale` is
  // maxValue / (slopeBase ^ maxValue - 1), or 0 for an exaggeration of 0.5.
  const scaledSlope = [
    'case',
    ['==', v('slopeScale'), 0],
    slope,
    ['*', ['-', ['^', v('slopeBase'), slope], 1], v('slopeScale')],
  ];
  const intensityScale = saturate(['*', intensity, 2]);
  const accentScale = ['*', ['-', 1, ['cos', scaledSlope]], intensityScale];
  const shade = shadeOf(aspectOf(dzdx, dzdy));
  const shadeScale = ['*', ['sin', scaledSlope], intensityScale];
  const [sr, sg, sb, sa] = mix(
    ['*', ['-', 1, shade], shadeScale],
    ['*', shade, shadeScale],
  );
  const accent = (c) => [
    '*',
    ['*', color('accent', c), accentScale],
    ['-', 1, sa],
  ];
  return [
    ['+', accent('R'), sr],
    ['+', accent('G'), sg],
    ['+', accent('B'), sb],
    ['+', accent('A'), sa],
  ];
}

/**
 * Igor hillshade, which minimizes effects on underlying map features.
 * @param {Array} dzdx Derivative in x, scaled by the exaggeration.
 * @param {Array} dzdy Derivative in y, scaled by the exaggeration.
 * @return {Array<Array>} Premultiplied r, g, b, a.
 */
function igorShade(dzdx, dzdy) {
  const slopeStrength = [
    '*',
    ['atan', ['sqrt', ['+', ['*', dzdx, dzdx], ['*', dzdy, dzdy]]]],
    2 / PI,
  ];
  const aspectStrength = ['-', 1, shadeOf(aspectOf(dzdx, dzdy))];
  return mix(
    ['*', slopeStrength, aspectStrength],
    ['*', slopeStrength, ['-', 1, aspectStrength]],
  );
}

/**
 * @param {Array} dzdx Derivative in x, scaled by the exaggeration.
 * @param {Array} dzdy Derivative in y, scaled by the exaggeration.
 * @param {number} light Light index.
 * @return {Array} Cosine of the angle between light and surface normal.
 */
function incidence(dzdx, dzdy, light) {
  return [
    '/',
    [
      '-',
      v(`light${light}Z`),
      ['-', ['*', dzdy, v(`light${light}Y`)], ['*', dzdx, v(`light${light}X`)]],
    ],
    ['sqrt', ['+', 1, ['*', dzdx, dzdx], ['*', dzdy, dzdy]]],
  ];
}

/**
 * Basic (one light) and multidirectional (several lights) hillshade. Each
 * light adds its highlight or shadow color, weighted by `light<i>Weight`.
 * @param {Array} dzdx Derivative in x, scaled by the exaggeration.
 * @param {Array} dzdy Derivative in y, scaled by the exaggeration.
 * @param {number} lights Number of lights.
 * @return {Array<Array>} Premultiplied r, g, b, a.
 */
function directionalShade(dzdx, dzdy, lights) {
  /** @type {Array<Array<Array>>} */
  const sums = [[], [], [], []];
  for (let i = 0; i < lights; ++i) {
    const shade = saturate(incidence(dzdx, dzdy, i));
    const weight = v(`light${i}Weight`);
    const highlight = ['*', ['-', ['*', 2, shade], 1], weight];
    const shadow = ['*', ['-', 1, ['*', 2, shade]], weight];
    ['R', 'G', 'B', 'A'].forEach((c, j) => {
      sums[j].push([
        'case',
        ['>', shade, 0.5],
        ['*', color(`highlight${i}`, c), highlight],
        ['*', color(`shadow${i}`, c), shadow],
      ]);
    });
  }
  return sums.map((terms) => (terms.length > 1 ? ['+', ...terms] : terms[0]));
}

/**
 * Combined hillshade, which combines slope and oblique shading.
 * @param {Array} dzdx Derivative in x, scaled by the exaggeration.
 * @param {Array} dzdy Derivative in y, scaled by the exaggeration.
 * @return {Array<Array>} Premultiplied r, g, b, a.
 */
function combinedShade(dzdx, dzdy) {
  const x = ['clamp', incidence(dzdx, dzdy, 0), -1, 1];
  // acos(x)
  const angle = ['atan', ['sqrt', ['-', 1, ['*', x, x]]], x];
  const cang = ['clamp', angle, 0, PI / 2];
  const slopeAtan = [
    '*',
    ['atan', ['sqrt', ['+', ['*', dzdx, dzdx], ['*', dzdy, dzdy]]]],
    4 / PI / PI,
  ];
  return mix(['*', cang, slopeAtan], ['*', ['-', PI / 2, cang], slopeAtan]);
}

/**
 * Color expression for a hillshade.
 * @param {string} encoding DEM encoding, `'mapbox'` or `'terrarium'`.
 * @param {string} [method] Hillshade method. Default is `'standard'`.
 * @return {Array} Color expression.
 */
export function hillshadeColor(encoding, method = 'standard') {
  // Neighbors are two texels apart. A texel is the size of a pixel of the tile
  // being drawn, also when it stands in for a tile of another zoom level.
  // `metersPerUnit` converts it to meters at the view center, and
  // `zoomExaggeration` amplifies derivatives at low zoom levels like MapLibre.
  // All methods but the standard one also scale by the exaggeration.
  const scale =
    method === 'standard'
      ? v('zoomExaggeration')
      : ['*', v('zoomExaggeration'), v('exaggeration'), 2];
  const derivative = (x, y) => [
    '*',
    [
      '/',
      ['-', elevation(x, y, encoding), elevation(-x, -y, encoding)],
      ['*', 2, ['tileResolution'], v('metersPerUnit')],
    ],
    scale,
  ];
  const dzdx = derivative(1, 0);
  const dzdy = derivative(0, 1);
  const [r, g, b, a] =
    method === 'igor'
      ? igorShade(dzdx, dzdy)
      : method === 'basic'
        ? directionalShade(dzdx, dzdy, 1)
        : method === 'combined'
          ? combinedShade(dzdx, dzdy)
          : method === 'multidirectional'
            ? directionalShade(dzdx, dzdy, MAX_LIGHTS)
            : standardShade(dzdx, dzdy);
  // Straight alpha, like the Raster operation writes into ImageData.
  const straight = (c) => ['case', ['>', a, 0], ['*', 255, ['/', c, a]], 0];
  return ['color', straight(r), straight(g), straight(b), a];
}

/**
 * @param {Object|undefined} value Style spec color, premultiplied.
 * @param {string} prefix Variable name prefix.
 * @param {Object<string, number>} variables Variables to add the color to.
 */
function addColor(value, prefix, variables) {
  variables[prefix + 'R'] = value ? value.r : 0;
  variables[prefix + 'G'] = value ? value.g : 0;
  variables[prefix + 'B'] = value ? value.b : 0;
  variables[prefix + 'A'] = value ? value.a : 0;
}

/**
 * Style variables of a hillshade, from the values `resolveHillshade()` stores.
 * Without values, the variables are there but shade nothing.
 * @param {Object} [data] Resolved hillshade paint properties.
 * @param {number} [metersPerUnit] Meters per map unit at the view center.
 * @return {Object<string, number>} Style variables.
 */
export function hillshadeVariables(data, metersPerUnit = 1) {
  const exaggeration = data ? data.exaggeration : 0;
  const zoom = data ? data.zoom : 15;
  const method = data ? data.method : 'standard';
  const azimuths = data ? data.azimuths : [0];
  const altitudes = data ? data.altitudes : [45];
  const shadowColors = data ? data.shadowColors : [];
  const highlightColors = data ? data.highlightColors : [];
  // Like MapLibre's hillshade_prepare.fragment.glsl, derivatives are amplified
  // at low zooms so the hillshade remains visible.
  const exaggerationFactor = zoom < 2 ? 0.4 : zoom < 4.5 ? 0.35 : 0.3;
  const base = 1.875 - exaggeration * 1.75;
  const maxValue = 0.5 * PI;
  /** @type {Object<string, number>} */
  const variables = {
    exaggeration,
    azimuth: (azimuths[0] * PI) / 180 + PI,
    slopeBase: base,
    slopeScale:
      exaggeration !== 0.5 ? maxValue / (Math.pow(base, maxValue) - 1) : 0,
    metersPerUnit,
    zoomExaggeration:
      zoom < 15 ? Math.pow(2, (15 - zoom) * exaggerationFactor) : 1,
  };
  const multidirectional = method === 'multidirectional';
  const lights = multidirectional
    ? Math.min(
        azimuths.length,
        altitudes.length,
        shadowColors.length,
        highlightColors.length,
        MAX_LIGHTS,
      )
    : 1;
  for (let i = 0; i < MAX_LIGHTS; ++i) {
    const active = i < lights;
    // Only the multidirectional method lights from the azimuth itself.
    const azimuth =
      ((active ? azimuths[i] : 0) * PI) / 180 + (multidirectional ? 0 : PI);
    const altitude = ((active ? altitudes[i] : 0) * PI) / 180;
    const sign = multidirectional ? -1 : 1;
    variables[`light${i}X`] = sign * Math.sin(azimuth) * Math.cos(altitude);
    variables[`light${i}Y`] = sign * Math.cos(azimuth) * Math.cos(altitude);
    variables[`light${i}Z`] = Math.sin(altitude);
    variables[`light${i}Weight`] = active ? 1 / lights : 0;
    addColor(
      shadowColors[Math.min(i, shadowColors.length - 1)],
      `shadow${i}`,
      variables,
    );
    addColor(
      highlightColors[Math.min(i, highlightColors.length - 1)],
      `highlight${i}`,
      variables,
    );
  }
  addColor(data?.accentColor, 'accent', variables);
  return variables;
}
