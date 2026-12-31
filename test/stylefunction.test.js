import deepFreeze from 'deep-freeze';
import Feature from 'ol/Feature.js';
import {asColorLike} from 'ol/colorlike.js';
import LineString from 'ol/geom/LineString.js';
import Point from 'ol/geom/Point.js';
import Polygon from 'ol/geom/Polygon.js';
import VectorLayer from 'ol/layer/Vector.js';
import Icon from 'ol/style/Icon.js';
import {shared as sharedIconImageCache} from 'ol/style/IconImageCache.js';
import Stroke from 'ol/style/Stroke.js';
import Text from 'ol/style/Text.js';
import should from 'should';
import {
  apply,
  stylefunction as applyStylefunction,
  getFeatureState,
  getLayer,
  getStyleForLayer,
  recordStyleLayer,
  renderTransparent,
  setFeatureState,
  updateMapboxLayer,
} from '../src/index.js';
import {getSpriteImageForIcon} from '../src/stylefunction.js';
import {defaultResolutions} from '../src/util.js';
import spriteData from './fixtures/sprites.json';
import states from './fixtures/states.json';

describe('stylefunction', function () {
  describe('OpenLayers Style object creation', function () {
    let feature, layer;
    beforeEach(function () {
      feature = new Feature(
        new Polygon([
          [
            [-1, -1],
            [-1, 1],
            [1, 1],
            [1, -1],
            [-1, -1],
          ],
        ]),
      );
      layer = new VectorLayer();
    });

    afterEach(function () {
      recordStyleLayer(false);
      renderTransparent(false);
    });

    it('does not modify the input style object', function () {
      const style = JSON.parse(JSON.stringify(states));
      style.id = 'states';
      deepFreeze(style);
      should.doesNotThrow(function () {
        applyStylefunction(layer, style, 'states');
      });
    });

    it('does not modify the input style offsets', function (done) {
      const style = {
        version: '8',
        id: 'test',
        name: 'test',
        sprite: '/fixtures/sprites',
        sources: {
          'geojson': {
            type: 'geojson',
            data: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: {
                    type: 'Point',
                    coordinates: [0, 0],
                  },
                },
              ],
            },
          },
        },
        layers: [
          {
            id: 'test',
            type: 'symbol',
            source: 'geojson',
            layout: {
              'symbol-placement': 'point',
              'icon-image': 'amenity_firestation',
              'icon-offset': [0, 10],
            },
          },
        ],
      };
      const json = JSON.stringify(style);
      apply(document.createElement('div'), style)
        .then(function (map) {
          map.setSize([100, 100]);
          map.once('rendercomplete', function () {
            try {
              should(JSON.stringify(style)).equal(json);
              done();
            } catch (e) {
              done(e);
            }
          });
        })
        .catch(function (err) {
          done(err);
        });
    });

    it('creates a style function with all layers of a source', function () {
      const style = applyStylefunction(layer, states, 'states');
      should(style).be.a.Function();
      feature.set('PERSONS', 2000000);
      should(style(feature, 1)).be.an.Array();
      feature.set('PERSONS', 4000000);
      should(style(feature, 1)).be.an.Array();
      feature.set('PERSONS', 6000000);
      should(style(feature, 1)).be.an.Array();
    });

    it('creates a style function with some layers of a source', function () {
      const style = applyStylefunction(layer, states, ['population_lt_2m']);
      should(style).be.a.Function;
      feature.set('PERSONS', 2000000);
      should(style(feature, 1)).be.an.Array();
      feature.set('PERSONS', 4000000);
      should(style(feature, 1)).be.undefined();
      feature.set('PERSONS', 6000000);
      should(style(feature, 1)).be.undefined();
    });

    it('does not share cached values between styles with the same id', function () {
      function createStyle(color) {
        return {
          version: 8,
          id: 'same-id',
          sources: {
            geojson: {
              type: 'geojson',
              data: {type: 'FeatureCollection', features: []},
            },
          },
          layers: [
            {
              id: 'fill',
              type: 'fill',
              source: 'geojson',
              paint: {'fill-color': color},
            },
          ],
        };
      }
      const red = applyStylefunction(
        new VectorLayer(),
        createStyle('red'),
        'geojson',
      );
      should(red(feature, 1)[0].getFill().getColor()).eql('rgba(255,0,0,1)');
      const blue = applyStylefunction(layer, createStyle('blue'), 'geojson');
      should(blue(feature, 1)[0].getFill().getColor()).eql('rgba(0,0,255,1)');
    });

    describe('called directly, without apply() or applyStyle()', function () {
      function createStyle(paint) {
        return {
          version: 8,
          id: 'same-id',
          sources: {
            geojson: {
              type: 'geojson',
              data: {type: 'FeatureCollection', features: []},
            },
          },
          layers: [{id: 'fill', type: 'fill', source: 'geojson', paint}],
        };
      }

      it('restyles a layer with a new style object', function () {
        const red = applyStylefunction(
          layer,
          createStyle({'fill-color': 'red'}),
          'geojson',
        );
        red(feature, 1);
        const blue = applyStylefunction(
          layer,
          createStyle({'fill-color': 'blue'}),
          'geojson',
        );
        should(blue(feature, 1)[0].getFill().getColor()).eql('rgba(0,0,255,1)');
      });

      it('restyles a layer with a new style string', function () {
        const red = applyStylefunction(
          layer,
          JSON.stringify(createStyle({'fill-color': 'red'})),
          'geojson',
        );
        red(feature, 1);
        const blue = applyStylefunction(
          layer,
          JSON.stringify(createStyle({'fill-color': 'blue'})),
          'geojson',
        );
        should(blue(feature, 1)[0].getFill().getColor()).eql('rgba(0,0,255,1)');
      });

      it('reuses the cache when called again with the same style object', function () {
        const glStyle = createStyle({'fill-color': 'red'});
        const red = applyStylefunction(layer, glStyle, 'geojson');
        red(feature, 1);
        // Cached values are kept until the layer is updated with
        // updateMapboxLayer(), so an in-place change is not picked up.
        glStyle.layers[0].paint['fill-color'] = 'blue';
        const style = applyStylefunction(layer, glStyle, 'geojson');
        should(style(feature, 1)[0].getFill().getColor()).eql(
          'rgba(255,0,0,1)',
        );
      });

      it('applies renderTransparent() to an existing style function', function () {
        const style = applyStylefunction(
          layer,
          createStyle({
            'fill-color': 'rgba(0,0,0,0)',
            'fill-outline-color': 'red',
          }),
          'geojson',
        );
        should(style(feature, 1)[0].getFill()).be.null();
        renderTransparent(true);
        should(style(feature, 1)[0].getFill().getColor()).eql('transparent');
      });

      it('lets the layer and its style be garbage collected', async function () {
        should(window.gc).be.a.Function();
        const collected = new Set();
        const registry = new FinalizationRegistry((kind) =>
          collected.add(kind),
        );
        // Keeps the layer and style out of this function's scope.
        function styleLayer() {
          const olLayer = new VectorLayer();
          const glStyle = createStyle({'fill-color': 'red'});
          applyStylefunction(olLayer, glStyle, 'geojson')(feature, 1);
          registry.register(olLayer, 'layer');
          registry.register(glStyle, 'style');
        }
        styleLayer();
        for (let i = 0; i < 10 && collected.size < 2; ++i) {
          window.gc();
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        should([...collected].sort()).eql(['layer', 'style']);
      });
    });

    it('Don not match layer ids to string `sourceOrLayers`', function () {
      const style = applyStylefunction(layer, states, 'population_lt_2m');
      should(style).be.a.Function;
      feature.set('PERSONS', 2000000);
      should(style(feature, 1)).be.undefined();
    });

    it('should handle has and !has', function () {
      const style = applyStylefunction(layer, states, ['has_male']);
      should(style).be.a.Function;
      should(style(feature, 1)).be.undefined();
      feature.set('MALE', 20000);
      should(style(feature, 1)).be.an.Array();
      const style2 = applyStylefunction(layer, states, ['not_has_male']);
      should(style2(feature, 1)).be.undefined();
      feature.unset('MALE');
      should(style2(feature, 1)).be.an.Array();
    });

    it('should handle layer visibility', function () {
      const style = applyStylefunction(layer, states, ['state_names']);
      should(style(feature, 1)).be.undefined();
    });

    it('records the style layer the feature belongs to', function () {
      const style = applyStylefunction(layer, states, [
        'population_lt_2m',
        'population_gt_4m',
      ]);
      recordStyleLayer(true);
      feature.set('PERSONS', 5000000);
      style(feature, 1);
      should(feature.get('mapbox-layer').id).equal('population_gt_4m');
      feature.set('PERSONS', 1000000);
      style(feature, 1);
      should(feature.get('mapbox-layer').id).equal('population_lt_2m');
    });

    it('does not render transparent content by default', function () {
      const styleObject = JSON.parse(JSON.stringify(states));
      styleObject.layers.push({
        'id': 'transparent',
        'type': 'fill',
        'source': 'states',
        'paint': {
          'fill-color': 'rgba(0,0,0,0)',
        },
      });
      const styleFn = applyStylefunction(layer, styleObject, ['transparent']);
      const style = styleFn(feature, 1);
      should(style).be.undefined;
    });

    it('renders transparent content when `renderTransparent(true)` is set', function () {
      const styleObject = JSON.parse(JSON.stringify(states));
      styleObject.layers.push({
        'id': 'transparent',
        'type': 'fill',
        'source': 'states',
        'paint': {
          'fill-color': 'rgba(0,0,0,0)',
        },
      });
      renderTransparent(true);
      const styleFn = applyStylefunction(layer, styleObject, ['transparent']);
      const style = styleFn(feature, 1);
      should(style).be.an.Array();
      should(style[0].getFill().getColor()).eql('transparent');
    });

    it('renders the correct fill color with opacity', function () {
      const styleObject = JSON.parse(JSON.stringify(states));
      styleObject.layers.push({
        'id': 'transparent',
        'type': 'fill',
        'source': 'states',
        'paint': {
          'fill-color': 'rgba(16,234,42,0.5)',
        },
      });
      renderTransparent(true);
      const styleFn = applyStylefunction(layer, styleObject, ['transparent']);
      const style = styleFn(feature, 1);
      should(style).be.an.Array();
      should(style[0].getFill().getColor()).eql('rgba(16,234,42,0.5)');
    });

    it('renders the outline when fill has zero opacity', function () {
      const styleObject = JSON.parse(JSON.stringify(states));
      styleObject.layers.push({
        'id': 'transparent',
        'type': 'fill',
        'source': 'states',
        'paint': {
          'fill-color': 'rgba(16,234,42,0)',
          'fill-outline-color': 'red',
        },
      });
      renderTransparent(false);
      const styleFn = applyStylefunction(layer, styleObject, ['transparent']);
      const style = styleFn(feature, 1);
      should(style).be.an.Array();
      should(style[0].getFill()).eql(null);
      should(style[0].getStroke().getColor()).eql('rgba(255,0,0,1)');
    });

    it('omits the outline of a fill without antialiasing', function () {
      const styleObject = JSON.parse(JSON.stringify(states));
      for (const antialias of [true, false]) {
        styleObject.layers.push({
          'id': `antialias-${antialias}`,
          'type': 'fill',
          'source': 'states',
          'paint': {
            'fill-color': 'blue',
            'fill-outline-color': 'red',
            'fill-antialias': antialias,
          },
        });
      }
      const getStyles = (id) =>
        applyStylefunction(layer, styleObject, [id])(feature, 1);
      should(getStyles('antialias-true').length).eql(2);
      const styles = getStyles('antialias-false');
      should(styles.length).eql(1);
      should(styles[0].getFill().getColor()).eql('rgba(0,0,255,1)');
      should(styles[0].getStroke()).be.null();
    });

    it('renders fills without a stroke', function () {
      const styleObject = JSON.parse(JSON.stringify(states));
      styleObject.layers.push({
        'id': 'fill',
        'type': 'fill',
        'source': 'states',
        'paint': {'fill-color': 'blue'},
      });
      const styleFn = applyStylefunction(layer, styleObject, ['fill']);
      const styles = styleFn(feature, 1);
      should(styles.length).eql(1);
      should(styles[0].getStroke()).be.null();
    });

    it('renders the outline above the fills of the layer', function () {
      const styleObject = JSON.parse(JSON.stringify(states));
      styleObject.layers = [
        {
          'id': 'line',
          'type': 'line',
          'source': 'states',
          'filter': ['==', ['get', 'line'], true],
          'paint': {
            'line-dasharray': [1, 2],
            'line-offset': 3,
          },
        },
        {
          'id': 'outline',
          'type': 'fill',
          'source': 'states',
          'filter': ['!=', ['get', 'line'], true],
          'paint': {
            'fill-color': ['get', 'color'],
            'fill-outline-color': 'red',
          },
        },
      ];
      const styleFn = applyStylefunction(layer, styleObject, 'states');
      feature.setProperties({line: true});
      styleFn(feature, 1);
      // The outline reuses the style of the line
      feature.setProperties({line: false, color: 'rgba(0,0,0,0)'});
      const outline = styleFn(feature, 1)[0];
      should(outline.getStroke().getLineDash()).be.null();
      should(outline.getStroke().getOffset()).eql(0);

      feature.setProperties({color: 'blue'});
      const styles = styleFn(feature, 1);
      should(styles.length).eql(2);
      should(styles[0].getFill().getColor()).eql('rgba(0,0,255,1)');
      should(styles[0].getStroke()).be.null();
      should(styles[1].getFill()).be.null();
      should(styles[1].getStroke().getColor()).eql('rgba(255,0,0,1)');
      should(styles[1].getZIndex()).be.above(styles[0].getZIndex());
    });

    it('supports feature-state (layer)', function () {
      feature.setId(1);
      const styleObject = JSON.parse(JSON.stringify(states));
      styleObject.layers.push({
        'id': 'red_blue',
        'type': 'fill',
        'source': 'states',
        'paint': {
          'fill-color': [
            'case',
            ['boolean', ['feature-state', 'hover'], false],
            'blue',
            'red',
          ],
        },
      });
      const styleFn = applyStylefunction(layer, styleObject, ['red_blue']);
      let style = styleFn(feature, 1);
      should(style).be.an.Array();
      should(style[0].getFill().getColor()).eql('rgba(255,0,0,1)');
      setFeatureState(layer, {source: 'states', id: 1}, {hover: true});
      should(getFeatureState(layer, {source: 'states', id: 1})).eql({
        hover: true,
      });
      style = styleFn(feature, 1);
      should(style[0].getFill().getColor()).eql('rgba(0,0,255,1)');
      setFeatureState(layer, {source: 'states', id: 1}, null);
      style = styleFn(feature, 1);
      should(style[0].getFill().getColor()).eql('rgba(255,0,0,1)');
    });

    it('only redraws the layer when the feature state changes', function () {
      applyStylefunction(layer, states, 'states');
      const identifier = {source: 'states', id: 1};
      const state = {hover: true};
      let changes = 0;
      layer.on('change', () => ++changes);

      setFeatureState(layer, identifier, null);
      should(changes).equal(0);
      setFeatureState(layer, identifier, state);
      should(changes).equal(1);
      setFeatureState(layer, identifier, {hover: true});
      should(changes).equal(1);
      setFeatureState(layer, identifier, {hover: true, selected: true});
      should(changes).equal(2);
      setFeatureState(layer, identifier, state);
      state.hover = false;
      setFeatureState(layer, identifier, state);
      should(changes).equal(4);
      setFeatureState(layer, identifier, null);
      should(changes).equal(5);
    });

    it('does not fail with line-offset when Stroke has no setOffset method', function () {
      const lineFeature = new Feature(
        new LineString([
          [-1, 0],
          [1, 0],
        ]),
      );
      lineFeature.set('mvt:layer', 'roads');
      const styleObject = {
        version: 8,
        sources: {
          roads: {
            type: 'geojson',
            data: {type: 'FeatureCollection', features: []},
          },
        },
        layers: [
          {
            id: 'road',
            type: 'line',
            source: 'roads',
            'source-layer': 'roads',
            paint: {
              'line-color': '#ff0000',
              'line-width': 4,
              'line-offset': 2,
            },
          },
        ],
      };
      // Temporarily remove setOffset to simulate older OpenLayers versions
      const originalSetOffset = Stroke.prototype.setOffset;
      delete Stroke.prototype.setOffset;
      try {
        const lineLayer = new VectorLayer();
        const styleFn = applyStylefunction(lineLayer, styleObject, ['road']);
        should.doesNotThrow(function () {
          styleFn(lineFeature, 1);
        });
      } finally {
        Stroke.prototype.setOffset = originalSetOffset;
      }
    });
  });

  describe('Points with labels', function () {
    let style;
    beforeEach(function () {
      style = {
        version: '8',
        name: 'test',
        sources: {
          'geojson': {
            type: 'geojson',
            data: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: {
                    type: 'Point',
                    coordinates: [0, 0],
                  },
                  properties: {
                    'name': 'test',
                  },
                },
              ],
            },
          },
        },
        layers: [
          {
            id: 'test',
            type: 'symbol',
            source: 'geojson',
            layout: {
              'symbol-placement': 'point',
              'icon-image': 'donut',
              'text-anchor': 'bottom',
              'text-line-height': 1.2,
              'text-field': '{name}\n',
              'text-font': ['sans-serif'],
              'text-size': 12,
              'text-justify': 'center',
            },
            paint: {
              'text-halo-width': 2,
            },
          },
        ],
      };
    });

    it('calculates correct offsetY', function (done) {
      apply(document.createElement('div'), style)
        .then(function (map) {
          const layer = map.getLayers().item(0);
          const styleFunction = layer.getStyle();
          const feature = layer.getSource().getFeatures()[0];
          const styles = styleFunction(feature, 1);
          const text = styles[0].getText();
          const textHaloWidth = style.layers[0].paint['text-halo-width'];
          const textLineHeight = style.layers[0].layout['text-line-height'];
          const textSize = style.layers[0].layout['text-size'];
          // offsetY is the halo width plus half the distance between two lines
          should(text.getOffsetY()).eql(
            -textHaloWidth - 0.5 * (textLineHeight - 1) * textSize,
          );
          done();
        })
        .catch(function (err) {
          done(err);
        });
    });

    it('trims the label-field', function (done) {
      apply(document.createElement('div'), style)
        .then(function (map) {
          const layer = map.getLayers().item(0);
          const styleFunction = layer.getStyle();
          const feature = layer.getSource().getFeatures()[0];
          const styles = styleFunction(feature, 1);
          const text = styles[0].getText();
          should(text.getText()).eql('test');
          done();
        })
        .catch(function (err) {
          done(err);
        });
    });

    it('Zero width text halo should be no halo', function (done) {
      style.layers[0].paint['text-halo-color'] = 'red';
      style.layers[0].paint['text-halo-width'] = 0;
      apply(document.createElement('div'), style)
        .then(function (map) {
          const layer = map.getLayers().item(0);
          const styleFunction = layer.getStyle();
          const feature = layer.getSource().getFeatures()[0];
          const styles = styleFunction(feature, 1);
          const text = styles[0].getText();
          should(text.getStroke()).be.undefined();
          done();
        })
        .catch(function (err) {
          done(err);
        });
    });
  });

  describe('Declutter mode', function () {
    let style;
    beforeEach(function () {
      style = {
        version: '8',
        name: 'test',
        sprite: '/fixtures/sprites',
        sources: {
          'geojson': {
            type: 'geojson',
            data: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: {
                    type: 'Point',
                    coordinates: [0, 0],
                  },
                  properties: {
                    'name': 'test',
                  },
                },
              ],
            },
          },
        },
        layers: [
          {
            id: 'test',
            type: 'symbol',
            source: 'geojson',
            layout: {
              'symbol-placement': 'point',
              'icon-image': 'amenity_firestation',
              'text-anchor': 'bottom',
              'text-line-height': 1.2,
              'text-field': '{name}\n',
              'text-font': ['sans-serif'],
              'text-size': 12,
              'text-justify': 'center',
            },
            paint: {
              'text-halo-width': 2,
              'icon-color': 'rgba(255,255,255,1)',
            },
          },
        ],
      };
    });

    describe('icon decluttering', function () {
      it('sets the declutter-mode "declutter" if not allow-overlap', function (done) {
        style.layers[0].layout['icon-allow-overlap'] = false;
        style.layers[0].layout['icon-ignore-placement'] = false;
        apply(document.createElement('div'), style)
          .then(function (map) {
            const layer = map.getLayers().item(0);
            layer.once('change', () => {
              const styleFunction = layer.getStyle();
              const feature = layer.getSource().getFeatures()[0];
              const styles = styleFunction(feature, 1);
              const image = styles[0].getImage();
              should(image.getDeclutterMode()).eql('declutter');
              done();
            });
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('sets the declutter-mode "declutter" if not allow-overlap even if ignore-placement', function (done) {
        style.layers[0].layout['icon-allow-overlap'] = false;
        style.layers[0].layout['icon-ignore-placement'] = true;
        apply(document.createElement('div'), style)
          .then(function (map) {
            const layer = map.getLayers().item(0);
            layer.once('change', () => {
              const styleFunction = layer.getStyle();
              const feature = layer.getSource().getFeatures()[0];
              const styles = styleFunction(feature, 1);
              const image = styles[0].getImage();
              should(image.getDeclutterMode()).eql('declutter');
              done();
            });
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('sets the declutter-mode "obstacle" if allow-overlap and not ignore-placement', function (done) {
        style.layers[0].layout['icon-allow-overlap'] = true;
        style.layers[0].layout['icon-ignore-placement'] = false;
        apply(document.createElement('div'), style)
          .then(function (map) {
            const layer = map.getLayers().item(0);
            layer.once('change', () => {
              const styleFunction = layer.getStyle();
              const feature = layer.getSource().getFeatures()[0];
              const styles = styleFunction(feature, 1);
              const image = styles[0].getImage();
              should(image.getDeclutterMode()).eql('obstacle');
              done();
            });
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('sets the declutter-mode "none" if allow-overlap and ignore-placement', function (done) {
        style.layers[0].layout['icon-allow-overlap'] = true;
        style.layers[0].layout['icon-ignore-placement'] = true;
        apply(document.createElement('div'), style)
          .then(function (map) {
            const layer = map.getLayers().item(0);
            layer.once('change', () => {
              const styleFunction = layer.getStyle();
              const feature = layer.getSource().getFeatures()[0];
              const styles = styleFunction(feature, 1);
              const image = styles[0].getImage();
              should(image.getDeclutterMode()).eql('none');
              done();
            });
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('does not share icons between layers with different declutter modes', function (done) {
        const layout = {
          'icon-image': 'amenity_firestation',
          'icon-size': 2,
        };
        const paint = {'icon-color': 'rgba(255,255,255,1)'};
        style.layers = [
          {
            id: 'declutter',
            type: 'symbol',
            source: 'geojson',
            layout: Object.assign({'icon-allow-overlap': false}, layout),
            paint: paint,
          },
          {
            id: 'obstacle',
            type: 'symbol',
            source: 'geojson',
            layout: Object.assign({'icon-allow-overlap': true}, layout),
            paint: paint,
          },
        ];
        apply(document.createElement('div'), style)
          .then(function (map) {
            const layer = map.getLayers().item(0);
            layer.once('change', () => {
              const styleFunction = layer.getStyle();
              const feature = layer.getSource().getFeatures()[0];
              const styles = styleFunction(feature, 1);
              should(styles.length).eql(2);
              should(styles[0].getImage().getDeclutterMode()).eql('declutter');
              should(styles[1].getImage().getDeclutterMode()).eql('obstacle');
              done();
            });
          })
          .catch(function (err) {
            done(err);
          });
      });
    });

    describe('text decluttering', function () {
      if ('getDeclutterMode' in Text.prototype) {
        it('sets the declutter-mode "declutter" if not allow-overlap', function (done) {
          style.layers[0].layout['text-allow-overlap'] = false;
          style.layers[0].layout['text-ignore-placement'] = false;
          apply(document.createElement('div'), style)
            .then(function (map) {
              const layer = map.getLayers().item(0);
              layer.once('change', () => {
                const styleFunction = layer.getStyle();
                const feature = layer.getSource().getFeatures()[0];
                const styles = styleFunction(feature, 1);
                const text = styles[0].getText();
                should(text.getDeclutterMode()).eql('declutter');
                done();
              });
            })
            .catch(function (err) {
              done(err);
            });
        });

        it('sets the declutter-mode "declutter" if not allow-overlap even if ignore-placement', function (done) {
          style.layers[0].layout['text-allow-overlap'] = false;
          style.layers[0].layout['text-ignore-placement'] = true;
          apply(document.createElement('div'), style)
            .then(function (map) {
              const layer = map.getLayers().item(0);
              layer.once('change', () => {
                const styleFunction = layer.getStyle();
                const feature = layer.getSource().getFeatures()[0];
                const styles = styleFunction(feature, 1);
                const text = styles[0].getText();
                should(text.getDeclutterMode()).eql('declutter');
                done();
              });
            })
            .catch(function (err) {
              done(err);
            });
        });

        it('sets the declutter-mode "obstacle" if allow-overlap and not ignore-placement', function (done) {
          style.layers[0].layout['text-allow-overlap'] = true;
          style.layers[0].layout['text-ignore-placement'] = false;
          apply(document.createElement('div'), style)
            .then(function (map) {
              const layer = map.getLayers().item(0);
              layer.once('change', () => {
                const styleFunction = layer.getStyle();
                const feature = layer.getSource().getFeatures()[0];
                const styles = styleFunction(feature, 1);
                const text = styles[0].getText();
                should(text.getDeclutterMode()).eql('obstacle');
                done();
              });
            })
            .catch(function (err) {
              done(err);
            });
        });

        it('sets the declutter-mode "none" if allow-overlap and ignore-placement', function (done) {
          style.layers[0].layout['text-allow-overlap'] = true;
          style.layers[0].layout['text-ignore-placement'] = true;
          apply(document.createElement('div'), style)
            .then(function (map) {
              const layer = map.getLayers().item(0);
              layer.once('change', () => {
                const styleFunction = layer.getStyle();
                const feature = layer.getSource().getFeatures()[0];
                const styles = styleFunction(feature, 1);
                const text = styles[0].getText();
                should(text.getDeclutterMode()).eql('none');
                done();
              });
            })
            .catch(function (err) {
              done(err);
            });
        });
      }
    });

    it('sets optional on the icon and text', function (done) {
      if (!('setOptional' in Text.prototype)) {
        // Older OpenLayers versions do not have setOptional()
        this.skip();
      }
      style.layers[0].layout['icon-optional'] = true;
      apply(document.createElement('div'), style)
        .then(function (map) {
          const layer = map.getLayers().item(0);
          layer.once('change', () => {
            const styleFunction = layer.getStyle();
            const feature = layer.getSource().getFeatures()[0];
            const styles = styleFunction(feature, 1);
            should(styles[0].getImage().getOptional()).be.true();
            should(styles[0].getText().getOptional()).be.false();
            done();
          });
        })
        .catch(function (err) {
          done(err);
        });
    });
  });

  describe('Icon color with zero opacity', function () {
    let style;
    beforeEach(function () {
      style = {
        version: '8',
        name: 'test',
        sprite: '/fixtures/sprites',
        sources: {
          'geojson': {
            type: 'geojson',
            data: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: {
                    type: 'Point',
                    coordinates: [0, 0],
                  },
                  properties: {
                    'name': 'test',
                  },
                },
              ],
            },
          },
        },
        layers: [
          {
            id: 'test',
            type: 'symbol',
            source: 'geojson',
            layout: {
              'symbol-placement': 'point',
              'icon-image': 'amenity_firestation',
              'text-anchor': 'bottom',
              'text-line-height': 1.2,
              'text-field': '{name}\n',
              'text-font': ['sans-serif'],
              'text-size': 12,
              'text-justify': 'center',
            },
            paint: {
              'text-halo-width': 2,
              'icon-color': 'rgba(255,255,255,0)',
            },
          },
        ],
      };
    });

    it('does not create an image style when iconColor opacity is 0', function (done) {
      apply(document.createElement('div'), style)
        .then(function (map) {
          const layer = map.getLayers().item(0);
          layer.once('change', () => {
            const styleFunction = layer.getStyle();
            const feature = layer.getSource().getFeatures()[0];
            const styles = styleFunction(feature, 1);
            const text = styles[0].getText();
            should(text.getText()).eql('test');
            const image = styles[0].getImage();
            should(image).eql(undefined);
            done();
          });
        })
        .catch(function (err) {
          done(err);
        });
    });
  });

  describe('Fill patterns', function () {
    let feature, layer, style;
    beforeEach(function () {
      feature = new Feature(
        new Polygon([
          [
            [-1, -1],
            [-1, 1],
            [1, 1],
            [1, -1],
            [-1, -1],
          ],
        ]),
      );
      layer = new VectorLayer();
      style = {
        version: '8',
        name: 'test',
        sources: {
          'geojson': {
            type: 'geojson',
            data: {type: 'FeatureCollection', features: []},
          },
        },
        layers: [
          {
            id: 'fill',
            type: 'fill',
            source: 'geojson',
            paint: {
              'fill-pattern': 'amenity_firestation',
              'fill-opacity': ['get', 'opacity'],
            },
          },
        ],
      };
    });

    function createStyleFunction(sprites = spriteData) {
      const styleFunction = applyStylefunction(
        layer,
        style,
        'geojson',
        undefined,
        sprites,
        '/fixtures/sprites.png',
      );
      return new Promise((resolve) =>
        layer.once('change', () => resolve(styleFunction)),
      );
    }

    function getPattern(styleFunction, opacity, zoom = 15) {
      feature.set('opacity', opacity);
      const resolution = defaultResolutions[0] / 2 ** zoom;
      return styleFunction(feature, resolution)[0].getFill().getColor();
    }

    it('uses a pattern descriptor that resolves to a CanvasPattern', async function () {
      const styleFunction = await createStyleFunction();
      const pattern = getPattern(styleFunction, 1);
      should(Object.keys(pattern)).eql(['src', 'scale']);
      should(pattern.scale).equal(1);
      should(asColorLike(pattern)).be.instanceOf(CanvasPattern);
    });

    it('scales the pattern by the sprite pixel ratio', async function () {
      const styleFunction = await createStyleFunction({
        amenity_firestation: {
          ...spriteData.amenity_firestation,
          pixelRatio: 2,
        },
      });
      should(getPattern(styleFunction, 1).scale).equal(0.5);
    });

    it('keeps the pattern size at fractional zoom levels', async function () {
      const styleFunction = await createStyleFunction();
      should(getPattern(styleFunction, 1, 15.5)).equal(
        getPattern(styleFunction, 1, 15),
      );
    });

    it('bakes the opacity into the pattern image', async function () {
      const styleFunction = await createStyleFunction();
      const pattern = getPattern(styleFunction, 0.5);
      should(getPattern(styleFunction, 0.5)).equal(pattern);
      should(getPattern(styleFunction, 1).src).not.equal(pattern.src);
      should(getPattern(styleFunction, 0.501)).equal(pattern);
      should(getPattern(styleFunction, 0.51).src).not.equal(pattern.src);

      const image = sharedIconImageCache.get(pattern.src, null).getImage(1);
      const ctx = image.getContext('2d');
      const data = ctx.getImageData(0, 0, image.width, image.height).data;
      let maxAlpha = 0;
      for (let i = 3; i < data.length; i += 4) {
        maxAlpha = Math.max(maxAlpha, data[i]);
      }
      should(maxAlpha).be.within(1, 128);
    });

    it('registers the pattern again when the cache has expired it', async function () {
      const styleFunction = await createStyleFunction();
      const pattern = getPattern(styleFunction, 1);
      sharedIconImageCache.clear();
      should(asColorLike(pattern)).equal(null);
      should(getPattern(styleFunction, 1)).equal(pattern);
      should(asColorLike(pattern)).be.instanceOf(CanvasPattern);
    });

    it('draws the pattern from the sprite after an SDF icon was drawn', async function () {
      style.layers[0].paint['fill-color'] = 'red';
      style.layers.push({
        id: 'icon',
        type: 'symbol',
        source: 'geojson',
        layout: {'icon-image': 'sdf_icon'},
      });
      const styleFunction = await createStyleFunction({
        ...spriteData,
        sdf_icon: {...spriteData.amenity_firestation, sdf: true},
      });
      styleFunction(new Feature(new Point([0, 0])), defaultResolutions[0]);
      const pattern = getPattern(styleFunction, 1);

      const sprite = new Image();
      sprite.src = '/fixtures/sprites.png';
      await sprite.decode();
      const {x, y, width, height} = spriteData.amenity_firestation;
      const expected = document.createElement('canvas');
      expected.width = width;
      expected.height = height;
      const expectedContext = expected.getContext('2d');
      expectedContext.drawImage(
        sprite,
        x,
        y,
        width,
        height,
        0,
        0,
        width,
        height,
      );
      const image = sharedIconImageCache.get(pattern.src, null).getImage(1);
      should(image.getContext('2d').getImageData(0, 0, width, height).data).eql(
        expectedContext.getImageData(0, 0, width, height).data,
      );
    });

    it('does not tint SDF fill patterns without a fill color', async function () {
      const styleFunction = await createStyleFunction({
        ...spriteData,
        amenity_firestation: {
          ...spriteData.amenity_firestation,
          sdf: true,
        },
      });
      const pattern = getPattern(styleFunction, 1);

      const sprite = new Image();
      sprite.src = '/fixtures/sprites.png';
      await sprite.decode();
      const {x, y, width, height} = spriteData.amenity_firestation;
      const expected = document.createElement('canvas');
      expected.width = width;
      expected.height = height;
      const expectedContext = expected.getContext('2d');
      expectedContext.drawImage(
        sprite,
        x,
        y,
        width,
        height,
        0,
        0,
        width,
        height,
      );
      const image = sharedIconImageCache.get(pattern.src, null).getImage(1);
      should(image.getContext('2d').getImageData(0, 0, width, height).data).eql(
        expectedContext.getImageData(0, 0, width, height).data,
      );
    });

    it('colors SDF fill patterns using the fill color', async function () {
      style.layers[0].paint['fill-color'] = 'rgba(255, 0, 0, 0.5)';
      const styleFunction = await createStyleFunction({
        ...spriteData,
        amenity_firestation: {
          ...spriteData.amenity_firestation,
          sdf: true,
        },
      });

      const redPattern = getPattern(styleFunction, 0.5);
      const redImage = sharedIconImageCache
        .get(redPattern.src, null)
        .getImage(1);
      const redData = redImage
        .getContext('2d')
        .getImageData(0, 0, redImage.width, redImage.height).data;
      let maxAlpha = 0;
      let maxRed = 0;
      let hasRedPixel = false;
      for (let i = 0; i < redData.length; i += 4) {
        maxAlpha = Math.max(maxAlpha, redData[i + 3]);
        maxRed = Math.max(maxRed, redData[i]);
        if (redData[i] > 0) {
          hasRedPixel = true;
          should(redData[i + 1]).equal(0);
          should(redData[i + 2]).equal(0);
        }
      }
      should(hasRedPixel).equal(true);
      should(maxRed).be.greaterThan(200);
      should(maxAlpha).be.within(1, 64);
    });
  });

  describe('Dynamic images', function () {
    let style;
    beforeEach(function () {
      style = {
        version: '8',
        name: 'test',
        sprite: '/fixtures/sprites',
        sources: {
          'geojson': {
            type: 'geojson',
            data: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: {
                    type: 'Point',
                    coordinates: [0, 0],
                  },
                  properties: {
                    'name': 'test',
                  },
                },
              ],
            },
          },
        },
        layers: [
          {
            id: 'test',
            type: 'symbol',
            source: 'geojson',
            layout: {
              'symbol-placement': 'point',
              'icon-image': 'dynamic',
            },
            paint: {
              'icon-color': 'rgba(255,255,255,1)',
            },
          },
        ],
      };
    });

    it('should not create an image style, if getImage returns no image', function (done) {
      function getImage(layer, name) {
        return undefined;
      }
      apply(document.createElement('div'), style, {getImage: getImage})
        .then(function (map) {
          const layer = map.getLayers().item(0);
          layer.once('change', () => {
            const styleFunction = layer.getStyle();
            const feature = layer.getSource().getFeatures()[0];
            const styles = styleFunction(feature, 1);
            should(styles).be.undefined();
            done();
          });
        })
        .catch(function (err) {
          done(err);
        });
    });

    it('should create an image style, if a URL string is returned', function (done) {
      function getImage(layer, name) {
        return '/fixtures/hospital.png';
      }
      apply(document.createElement('div'), style, {getImage: getImage})
        .then(function (map) {
          const layer = map.getLayers().item(0);
          layer.once('change', () => {
            const styleFunction = layer.getStyle();
            const feature = layer.getSource().getFeatures()[0];
            const styles = styleFunction(feature, 1);
            const image = styles[0].getImage();
            should(image.getSrc()).endWith('/fixtures/hospital.png');
            done();
          });
        })
        .catch(function (err) {
          done(err);
        });
    });

    it('should create an image style, when an image is returned after a layer changed', function (done) {
      let elem = undefined;
      function getImage(layer, name) {
        return elem;
      }
      apply(document.createElement('div'), style, {getImage: getImage})
        .then(function (map) {
          const layer = map.getLayers().item(0);
          layer.once('change', () => {
            const styleFunction = layer.getStyle();
            const feature = layer.getSource().getFeatures()[0];
            const styles = styleFunction(feature, 1);
            should(styles).be.undefined();
            layer.once('change', () => {
              // on next change getImage returns an image
              const newstyles = styleFunction(feature, 1);
              const newimage = newstyles[0].getImage();
              should(newimage).not.be.undefined();
              done();
            });
            elem = new Image();
            elem.src = '/fixtures/hospital.png';
            layer.changed();
          });
        })
        .catch(function (err) {
          done(err);
        });
    });

    it('should create an image style, if dynamic HTML image is returned', function (done) {
      const elem = new Image();
      elem.src = '/fixtures/hospital.png';
      function getImage(layer, name) {
        return elem;
      }
      elem.addEventListener('load', function () {
        apply(document.createElement('div'), style, {getImage: getImage})
          .then(function (map) {
            const layer = map.getLayers().item(0);
            layer.once('change', () => {
              const styleFunction = layer.getStyle();
              const feature = layer.getSource().getFeatures()[0];
              const styles = styleFunction(feature, 1);
              const image = styles[0].getImage();
              should(image).not.be.undefined();
              done();
            });
          })
          .catch(function (err) {
            done(err);
          });
      });
    });

    it('should create an image style, if canvas is returned', function (done) {
      function getImage(layer, name) {
        const canvas = document.createElement('canvas');
        canvas.width = 20;
        canvas.height = 20;
        return canvas;
      }
      apply(document.createElement('div'), style, {getImage: getImage})
        .then(function (map) {
          const layer = map.getLayers().item(0);
          layer.once('change', () => {
            const styleFunction = layer.getStyle();
            const feature = layer.getSource().getFeatures()[0];
            const styles = styleFunction(feature, 1);
            const image = styles[0].getImage();
            should(image).not.be.undefined();
            done();
          });
        })
        .catch(function (err) {
          done(err);
        });
    });
  });

  describe('Icons along lines', function () {
    // OpenLayers versions without image placement get a single midpoint icon
    const itWithLinePlacement = 'setPlacement' in Icon.prototype ? it : it.skip;

    itWithLinePlacement('repeats icons along the line', function (done) {
      const style = {
        version: '8',
        name: 'test',
        sources: {
          'geojson': {
            type: 'geojson',
            data: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: {
                    type: 'LineString',
                    coordinates: [
                      [0, 0],
                      [1, 1],
                    ],
                  },
                  properties: {},
                },
              ],
            },
          },
        },
        layers: [
          {
            id: 'test',
            type: 'symbol',
            source: 'geojson',
            layout: {
              'symbol-placement': 'line',
              'symbol-spacing': 100,
              'icon-image': 'dynamic',
              'icon-rotate': 90,
            },
          },
        ],
      };
      apply(document.createElement('div'), style, {
        getImage: () => '/fixtures/hospital.png',
      })
        .then(function (map) {
          const layer = map.getLayers().item(0);
          const styleFunction = layer.getStyle();
          const feature = layer.getSource().getFeatures()[0];
          const styles = styleFunction(feature, 1);
          should(styles[0].getGeometry()).not.be.ok();
          const image = styles[0].getImage();
          should(image.getPlacement()).eql('line');
          should(image.getRepeat()).eql(100);
          should(image.getRotation()).eql(Math.PI / 2);
          should(image.getRotateWithView()).be.true();
          done();
        })
        .catch(function (err) {
          done(err);
        });
    });
  });

  describe('Max angle', function () {
    let style;
    beforeEach(function () {
      style = {
        version: '8',
        name: 'test',
        sources: {
          'geojson': {
            type: 'geojson',
            data: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: {
                    type: 'LineString',
                    coordinates: [
                      [0, 0],
                      [1, 1],
                    ],
                  },
                  properties: {
                    'name': 'test',
                  },
                },
              ],
            },
          },
        },
        layers: [
          {
            id: 'test',
            type: 'symbol',
            source: 'geojson',
            layout: {
              'symbol-placement': 'line',
              'text-field': '{name}',
            },
          },
        ],
      };
    });

    it('should set max angle when exists', function (done) {
      style.layers[0].layout['text-max-angle'] = 0;
      apply(document.createElement('div'), style)
        .then(function (map) {
          const layer = map.getLayers().item(0);
          const styleFunction = layer.getStyle();
          const feature = layer.getSource().getFeatures()[0];
          const styles = styleFunction(feature, 1);
          const text = styles[0].getText();
          should(text.getMaxAngle()).eql(0);
          done();
        })
        .catch(function (err) {
          done(err);
        });
    });

    it('should not set max angle when it doesnt exist', function (done) {
      apply(document.createElement('div'), style)
        .then(function (map) {
          const layer = map.getLayers().item(0);
          const styleFunction = layer.getStyle();
          const feature = layer.getSource().getFeatures()[0];
          const styles = styleFunction(feature, 1);
          const text = styles[0].getText();
          should(text.getMaxAngle()).eql(Math.PI / 4);
          done();
        })
        .catch(function (err) {
          done(err);
        });
    });
  });

  describe('Multiple related styles', function () {
    let style;
    beforeEach(function () {
      style = {
        version: '8',
        name: 'test',
        sources: {
          'geojson': {
            type: 'geojson',
            data: {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: {
                    type: 'Polygon',
                    coordinates: [
                      [
                        [-1, -1],
                        [-1, 1],
                        [1, 1],
                        [1, -1],
                        [-1, -1],
                      ],
                    ],
                  },
                },
              ],
            },
          },
        },
        layers: [
          {
            id: 'test',
            type: 'fill',
            source: 'geojson',
            paint: {
              'fill-color': '#A6CEE3',
            },
          },
        ],
      };
    });

    it('returns distinct values for same layer id', function (done) {
      const style1 = JSON.parse(JSON.stringify(style));
      const style2 = JSON.parse(JSON.stringify(style));
      style2.layers[0].paint['fill-color'] = '#B2DF8A';

      Promise.all([
        apply(document.createElement('div'), style1),
        apply(document.createElement('div'), style2),
      ])
        .then(function (maps) {
          const layer1 = maps[0].getLayers().item(0);
          const layer2 = maps[1].getLayers().item(0);
          const styleFunction1 = layer1.getStyle();
          const feature1 = layer1.getSource().getFeatures()[0];
          const styles1 = styleFunction1(feature1, 1);
          const fill1 = styles1[0].getFill();
          should(fill1.getColor()).eql('rgba(166,206,227,1)');
          const styleFunction2 = layer2.getStyle();
          const feature2 = layer2.getSource().getFeatures()[0];
          const styles2 = styleFunction2(feature2, 1);
          const fill2 = styles2[0].getFill();
          should(fill2.getColor()).eql('rgba(178,223,138,1)');
          done();
        })
        .catch(function (err) {
          done(err);
        });
    });
  });

  describe('Filter preselection', function () {
    function createStyle(filters) {
      return {
        version: 8,
        sources: {
          data: {
            type: 'geojson',
            data: {type: 'FeatureCollection', features: []},
          },
        },
        layers: filters.map((filter, i) => ({
          id: `layer${i}`,
          type: 'fill',
          source: 'data',
          filter,
          paint: {'fill-color': 'red'},
        })),
      };
    }

    function getZIndices(styleFunction, properties) {
      const feature = new Feature(
        new Polygon([
          [
            [0, 0],
            [0, 1],
            [1, 1],
            [0, 0],
          ],
        ]),
      );
      feature.setProperties(properties);
      return (styleFunction(feature, 1) || []).map((style) =>
        style.getZIndex(),
      );
    }

    it('matches the full filter evaluation and keeps style order', function () {
      const style = createStyle([
        undefined,
        ['==', 'class', 'road'],
        ['==', ['get', 'class'], 'water'],
        ['in', 'class', 'road', 'path'],
        ['all', ['==', '$type', 'Polygon'], ['in', 'kind', 'a', 'b']],
        ['match', ['get', 'class'], ['path', 'water'], true, false],
        ['in', ['get', 'kind'], ['literal', ['b']]],
        ['has', 'width'],
        ['==', 'rank', 1],
      ]);
      const styleFunction = applyStylefunction(
        new VectorLayer(),
        style,
        'data',
      );
      should(getZIndices(styleFunction, {class: 'road'})).eql([0, 1, 3]);
      should(getZIndices(styleFunction, {class: 'path', kind: 'b'})).eql([
        0, 3, 4, 5, 6,
      ]);
      should(getZIndices(styleFunction, {class: 'water', width: 6})).eql([
        0, 2, 5, 7,
      ]);
      should(getZIndices(styleFunction, {rank: '1'})).eql([0]);
      should(getZIndices(styleFunction, {rank: 1})).eql([0, 8]);
      should(getZIndices(styleFunction, {})).eql([0]);
    });

    it('uses updated layer filters', async function () {
      const style = createStyle([
        ['==', 'kind', 'road'],
        ['==', 'kind', 'water'],
      ]);
      const map = await apply(document.createElement('div'), style);
      await updateMapboxLayer(map, {
        ...style.layers[1],
        filter: ['==', 'kind', 'road'],
      });
      const styleFunction = getLayer(map, 'layer0').getStyleFunction();
      should(getZIndices(styleFunction, {kind: 'road'})).eql([0, 1]);
      should(getZIndices(styleFunction, {kind: 'water'})).eql([]);
      map.dispose();
    });
  });

  describe('getStyleForLayer()', function () {
    // create a mapbox style with a geojson source and two layers
    const style = {
      version: '8',
      name: 'test',
      sources: {
        'geojson': {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                geometry: {
                  type: 'Polygon',
                  coordinates: [
                    [
                      [-1, -1],
                      [-1, 1],
                      [1, 1],
                      [1, -1],
                      [-1, -1],
                    ],
                  ],
                },
              },
            ],
          },
        },
      },
      layers: [
        {
          id: 'test1',
          type: 'fill',
          source: 'geojson',
          paint: {
            'fill-color': '#A6CEE3',
          },
        },
        {
          id: 'test2',
          type: 'fill',
          source: 'geojson',
          paint: {
            'fill-color': '#B2DF8A',
          },
        },
      ],
    };

    it('returns the style for a layer', function (done) {
      apply(document.createElement('div'), style)
        .then(function (map) {
          const layer = map.getLayers().item(0);
          // use the getStyleForLayer function to get the styles array for the first layer
          // getStyleForLayer takes 4 arguments
          const [style1] = getStyleForLayer(
            layer.getSource().getFeatures()[0],
            1,
            layer,
            'test1',
          );
          should(style1.getFill().getColor()).eql('rgba(166,206,227,1)');
          // same as above fo the 2nd layer
          const [style2] = getStyleForLayer(
            layer.getSource().getFeatures()[0],
            1,
            layer,
            'test2',
          );
          should(style2.getFill().getColor()).eql('rgba(178,223,138,1)');
          done();
        })
        .catch(function (err) {
          done(err);
        });
    });
  });

  describe('Text color isolation between layers', function () {
    const style = {
      version: '8',
      id: 'text-color-isolation',
      name: 'text-color-isolation',
      sources: {
        'geojson': {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                geometry: {
                  type: 'Point',
                  coordinates: [0, 0],
                },
                properties: {
                  'name': 'test',
                },
              },
            ],
          },
        },
      },
      layers: [
        {
          id: 'road-labels',
          type: 'symbol',
          source: 'geojson',
          layout: {
            'text-field': '{name}',
            'text-font': ['sans-serif'],
            'text-size': 12,
          },
          paint: {
            'text-color': '#0000ff',
            'text-halo-color': '#ffffff',
            'text-halo-width': 1,
          },
        },
        {
          id: 'highway-shields',
          type: 'symbol',
          source: 'geojson',
          layout: {
            'text-field': '{name}',
            'text-font': ['sans-serif'],
            'text-size': 10,
          },
          paint: {
            'text-color': '#ff0000',
            'text-halo-color': '#000000',
            'text-halo-width': 0.5,
          },
        },
      ],
    };

    it('uses distinct text fill and halo colors for different layers', function (done) {
      apply(document.createElement('div'), style)
        .then(function (map) {
          const layer = map.getLayers().item(0);
          const feature = layer.getSource().getFeatures()[0];
          const styleFunction = layer.getStyle();
          // Both layers match the same feature, producing two styles
          const styles = styleFunction(feature, 1);
          should(styles.length).eql(2);

          // First style (road-labels) should have blue text
          should(styles[0].getText().getFill().getColor()).eql(
            'rgba(0,0,255,1)',
          );
          // Second style (highway-shields) should have red text
          should(styles[1].getText().getFill().getColor()).eql(
            'rgba(255,0,0,1)',
          );

          // Verify halo colors are also isolated
          should(styles[0].getText().getStroke().getColor()).eql(
            'rgba(255,255,255,1)',
          );
          should(styles[1].getText().getStroke().getColor()).eql(
            'rgba(0,0,0,1)',
          );
          done();
        })
        .catch(function (err) {
          done(err);
        });
    });
  });

  describe('getSpriteImageForIcon()', function () {
    const defaultSpriteImage = {
      image: new Image(),
      size: [100, 100],
    };
    const altImage = {
      image: new Image(),
      size: [100, 100],
    };
    const spriteImages = {
      'default': defaultSpriteImage,
      'alt': altImage,
    };
    it('returns the image for an icon from the default sprite', function () {
      const image = getSpriteImageForIcon('firestation', spriteImages);
      should(image).eql(defaultSpriteImage);
    });
    it('returns the image for an icon from the alt sprite', function () {
      const image = getSpriteImageForIcon('alt:firestation', spriteImages);
      should(image).eql(altImage);
    });
  });
});
