/**
 * Creates a raster operations layer from a base tile layer.
 * Applies hue rotation, saturation, contrast, and brightness adjustments.
 * @param {import("ol/layer/Tile.js").default} tileLayer Base raster tile layer.
 * @return {ImageLayer<Raster>} The raster operations layer.
 */
export function createRasterOpLayer(tileLayer: import("ol/layer/Tile.js").default): ImageLayer<Raster>;
/**
 * Creates a hillshade layer from a base tile layer.
 * @param {import("ol/layer/Tile.js").default} tileLayer Base raster tile layer.
 * @return {ImageLayer<Raster>} The hillshade layer.
 */
export function createHillshadeLayer(tileLayer: import("ol/layer/Tile.js").default): ImageLayer<Raster>;
/**
 * Attaches the `beforeoperations` event handler to a raster operations layer.
 * Reads raster paint properties from the style and passes them to the shader.
 * @param {ImageLayer<Raster>} layer The raster operations layer.
 * @param {Object} glLayer The Mapbox/MapLibre Style layer object.
 * @param {Object} options Options including `resolutions`.
 * @param {Object} functionCache Cache for style functions.
 */
export function configureRasterOpLayer(layer: ImageLayer<Raster>, glLayer: any, options: any, functionCache: any): void;
/**
 * Attaches the `beforeoperations` event handler to a hillshade layer.
 * Reads hillshade paint properties from the style and passes them to the shader.
 * @param {ImageLayer<Raster>} layer The hillshade layer.
 * @param {Object} glSource The Mapbox/MapLibre Style source object.
 * @param {Object} glLayer The Mapbox/MapLibre Style layer object.
 * @param {Object} options Options including `resolutions` and `projection`.
 * @param {Object} functionCache Cache for style functions.
 */
export function configureHillshadeLayer(layer: ImageLayer<Raster>, glSource: any, glLayer: any, options: any, functionCache: any): void;
/**
 * Shades relief on the GPU with the style of the DEM tile layer, instead of a
 * Raster source. Calls `onCanvas` when the layer turns out to render with
 * Canvas 2D, which cannot apply the style.
 * @param {import("ol/layer/BaseTile.js").default<any, any>} layer The DEM tile layer.
 * @param {Object} glSource The Mapbox/MapLibre Style source object.
 * @param {Object} glLayer The Mapbox/MapLibre Style layer object.
 * @param {Object} options Options including `resolutions` and `projection`.
 * @param {Object} functionCache Cache for style functions.
 * @param {function(): void} [onCanvas] Called outside of rendering when the
 * layer renders with Canvas 2D.
 */
export function configureHillshadeTileLayer(layer: import("ol/layer/BaseTile.js").default<any, any>, glSource: any, glLayer: any, options: any, functionCache: any, onCanvas?: () => void): void;
/**
 * Returns a prerender listener for raster layers that updates opacity.
 * @param {Object} glLayer The Mapbox/MapLibre Style layer object.
 * @param {import("ol/layer/Base.js").default} layer The OpenLayers layer.
 * @param {Object} functionCache Cache for style functions.
 * @return {function(import("ol/render/Event.js").default): void} Prerender listener.
 */
export function prerenderRasterLayer(glLayer: any, layer: import("ol/layer/Base.js").default, functionCache: any): (arg0: import("ol/render/Event.js").default) => void;
/**
 * @param {Object} glLayer The Mapbox/MapLibre Style layer object.
 * @param {Object} functionCache Cache for style functions.
 * @return {boolean|undefined} `false` for nearest neighbor resampling.
 */
export function getRasterInterpolate(glLayer: any, functionCache: any): boolean | undefined;
/**
 * Styles a tile layer like a `raster` or `hillshade` style layer, which is
 * what `stylefunction()` is for vector layers.
 * @param {import("ol/layer/BaseTile.js").default<any, any>} layer Tile layer.
 * @param {Object} glSource The Mapbox/MapLibre Style source object.
 * @param {Object} glLayer The Mapbox/MapLibre Style layer object.
 * @param {Object} options Options including `resolutions` and `projection`.
 * @param {Object} functionCache Cache for style functions.
 * @param {function(): void} [onCanvas] Called when a hillshade layer renders
 * with Canvas 2D, which cannot apply the style.
 * @return {boolean} The tile layer can render the style layer. If not, it
 * needs a Raster source, see `createRasterOpLayer` and `createHillshadeLayer`.
 */
export function styleRasterLayer(layer: import("ol/layer/BaseTile.js").default<any, any>, glSource: any, glLayer: any, options: any, functionCache: any, onCanvas?: () => void): boolean;
/**
 * Keys that indicate a raster layer requires shader operations.
 * @type {Array<string>}
 */
export const rasterOperationKeys: Array<string>;
import ImageLayer from 'ol/layer/Image.js';
import Raster from 'ol/source/Raster.js';
