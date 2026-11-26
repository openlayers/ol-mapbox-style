import should from 'should';
import {hillshadeColor, hillshadeVariables} from '../src/hillshadestyle.js';

describe('hillshadestyle', function () {
  it('builds a color expression for every hillshade method', function () {
    for (const method of [
      'standard',
      'basic',
      'combined',
      'igor',
      'multidirectional',
    ]) {
      should(hillshadeColor('mapbox', method)[0]).equal('color');
    }
  });

  it('weights the lights of the multidirectional method equally', function () {
    const color = {r: 0, g: 0, b: 0, a: 1};
    const variables = hillshadeVariables({
      method: 'multidirectional',
      exaggeration: 0.5,
      zoom: 10,
      azimuths: [270, 315],
      altitudes: [30, 30],
      shadowColors: [color, color],
      highlightColors: [color, color],
    });
    should(variables.light0Weight).equal(0.5);
    should(variables.light1Weight).equal(0.5);
    should(variables.light2Weight).equal(0);
  });
});
