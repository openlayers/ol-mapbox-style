/**
 * Color expression for a hillshade.
 * @param {string} encoding DEM encoding, `'mapbox'` or `'terrarium'`.
 * @param {string} [method] Hillshade method. Default is `'standard'`.
 * @return {Array} Color expression.
 */
export function hillshadeColor(encoding: string, method?: string): any[];
/**
 * Style variables of a hillshade, from the values `resolveHillshade()` stores.
 * Without values, the variables are there but shade nothing.
 * @param {Object} [data] Resolved hillshade paint properties.
 * @param {number} [metersPerUnit] Meters per map unit at the view center.
 * @return {Object<string, number>} Style variables.
 */
export function hillshadeVariables(data?: any, metersPerUnit?: number): {
    [x: string]: number;
};
