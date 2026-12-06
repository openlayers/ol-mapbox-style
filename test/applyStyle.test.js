import {Feature} from 'ol';
import MVT from 'ol/format/MVT.js';
import {Polygon} from 'ol/geom.js';
import ImageLayer from 'ol/layer/Image.js';
import Layer from 'ol/layer/Layer.js';
import TileLayer from 'ol/layer/Tile.js';
import VectorLayer from 'ol/layer/Vector.js';
import VectorTileLayer from 'ol/layer/VectorTile.js';
import {get} from 'ol/proj.js';
import Source from 'ol/source/Source.js';
import TileJSON from 'ol/source/TileJSON.js';
import VectorSource from 'ol/source/Vector.js';
import VectorTileSource from 'ol/source/VectorTile.js';
import {createXYZ} from 'ol/tilegrid.js';
import should from 'should';
import {spy} from 'sinon';

import {apply, applyStyle} from '../src/apply.js';
import {
  clearPendingRequests,
  defaultResolutions,
  getZoomForResolution,
} from '../src/util.js';
import geojsonWfsStyle from './fixtures/geojson-wfs.json';
import glStyle from './fixtures/osm-liberty/style.json';
import styleEmptySprite from './fixtures/style-empty-sprite.json';
import styleInvalidSpriteURL from './fixtures/style-invalid-sprite-url.json';
import styleInvalidVersion from './fixtures/style-invalid-version.json';
import styleMissingSprite from './fixtures/style-missing-sprite.json';

describe('applyStyle with source creation', function () {
  let originalFetch;
  const requests = [];
  beforeEach(function () {
    originalFetch = fetch;
    window.fetch = (request) => {
      requests.push(request);
      return originalFetch(request);
    };
  });
  afterEach(function () {
    window.fetch = originalFetch;
    requests.length = 0;
  });

  it('accepts incorrect source with simple 3-parameter configuration', function (done) {
    const layer = new VectorLayer();
    applyStyle(layer, '/fixtures/geojson.json', {
      source: 'not_in_style',
    })
      .then(() => {
        done(new Error('Expected to reject'));
      })
      .catch((e) => done());
  });
  it('accepts correct source with simple 3-parameter configuration', function (done) {
    const layer = new VectorLayer();
    applyStyle(layer, '/fixtures/geojson.json', {
      source: 'states',
    })
      .then(() => {
        done();
      })
      .catch((e) => done(e));
  });
  it('configures vector layer with source and style', function (done) {
    const layer = new VectorLayer();
    applyStyle(layer, '/fixtures/geojson.json').then(function () {
      try {
        should(layer.getSource()).be.an.instanceOf(VectorSource);
        should(layer.getSource().getUrl()).equal(
          `${location.origin}/fixtures/states.geojson`,
        );
        should(layer.getStyle()).be.an.instanceOf(Function);
        done();
      } catch (e) {
        done(e);
      }
    });
  });
  it('uses a Request object from the transformRequest option', function (done) {
    const layer = new VectorLayer();
    applyStyle(layer, '/fixtures/geojson.json', 'states', {
      transformRequest: function (url, type) {
        if (type === 'GeoJSON') {
          url += '?foo=bar';
        }
        return new Request(url);
      },
    }).then(function () {
      layer
        .getSource()
        .loadFeatures([0, 0, 10000, 10000], 10, get('EPSG:3857'));
      layer.getSource().once('change', () => {
        try {
          should(layer.getSource()).be.an.instanceOf(VectorSource);
          should(requests[requests.length - 1].url).equal(
            `${location.origin}/fixtures/states.geojson?foo=bar`,
          );
          should(layer.getStyle()).be.an.instanceOf(Function);
          done();
        } catch (e) {
          done(e);
        }
      });
    });
  });
  it('respects source options from layer config', function (done) {
    const source = new VectorSource();
    const layer = new VectorLayer({
      source: source,
    });
    const loader = function (extent, resolution, projection, success, failure) {
      fetch(/** @type {string} */ (layer.getSource().getUrl()))
        .then((response) => {
          response.json().then((json) => {
            const features = this.getFormat().readFeatures(json, {
              featureProjection: projection,
            });
            success(
              /** @type {Array<import("ol/Feature").default>} */ (features),
            );
          });
        })
        .catch((error) => {
          failure();
        });
    };
    layer.getSource().setLoader(loader);

    applyStyle(layer, '/fixtures/geojson.json', 'states').then(function () {
      try {
        should(layer.getSource()).equal(source);
        should(layer.getSource().getUrl()).equal(
          `${location.origin}/fixtures/states.geojson`,
        );
        should(layer.getSource().loader_).equal(loader);
        should(layer.getStyle()).be.an.instanceOf(Function);
        done();
      } catch (e) {
        done(e);
      }
    });
  });
  it('configures vector tile layer with source and style', function (done) {
    const layer = new VectorTileLayer();
    applyStyle(layer, '/fixtures/osm-liberty/style.json')
      .then(function () {
        try {
          should(layer.getSource()).be.an.instanceOf(VectorTileSource);
          should(layer.getSource().getUrls()[0]).equal(
            `${location.origin}/fixtures/osm-liberty/tiles/v3/{z}/{x}/{y}.pbf`,
          );
          should(layer.getStyle()).be.an.instanceOf(Function);
          should(layer.get('mapbox-source')).equal('openmaptiles');
          should(layer.get('mapbox-layers').length).equal(94);
          done();
        } catch (e) {
          done(e);
        }
      })
      .catch(function (e) {
        done(e);
      });
  });
  it('respects the transformRequest option', function (done) {
    const layer = new VectorTileLayer();
    applyStyle(layer, '/fixtures/osm-liberty/style.json', 'openmaptiles', {
      transformRequest(url, type) {
        if (type === 'Tiles') {
          url += '?foo=bar';
        }
        return url;
      },
    })
      .then(function () {
        try {
          should(layer.getSource()).be.an.instanceOf(VectorTileSource);
          const image = {};
          Object.defineProperty(image, 'src', {
            set: function (src) {
              should(src).equal(
                `${location.origin}/fixtures/osm-liberty/tiles/v3/0/0/0.pbf?foo=bar`,
              );
              should(layer.getStyle()).be.an.instanceOf(Function);
              done();
            },
          });
          const img = {getImage: () => image};
          layer.getSource().getTileLoadFunction()(
            img,
            `${location.origin}/fixtures/osm-liberty/tiles/v3/0/0/0.pbf`,
          );
        } catch (e) {
          done(e);
        }
      })
      .catch(function (e) {
        done(e);
      });
  });
  it('respects source options from layer config', function (done) {
    const source = new VectorTileSource({});
    const layer = new VectorTileLayer({
      source: source,
    });
    const loader = function (tile, url) {
      tile.setLoader(function (extent, resolution, projection) {
        fetch(url + '?foo=bar').then(function (response) {
          response.arrayBuffer().then(function (data) {
            const format = tile.getFormat();
            const features = format.readFeatures(data, {
              extent: extent,
              featureProjection: projection,
            });
            tile.setFeatures(features);
          });
        });
      });
    };
    layer.getSource().setTileLoadFunction(loader);
    applyStyle(layer, '/fixtures/osm-liberty/style.json', 'openmaptiles')
      .then(function () {
        try {
          should(layer.getSource()).equal(source);
          should(layer.getSource().getTileLoadFunction()).equal(loader);
          should(layer.getStyle()).be.an.instanceOf(Function);
          done();
        } catch (e) {
          done(e);
        }
      })
      .catch(function (e) {
        done(e);
      });
  });
  it('accepts options as 3rd argument', function (done) {
    const accessToken = 'mytoken';
    const mapboxLayer = new VectorLayer();
    applyStyle(mapboxLayer, 'mapbox://styles/my/style', {
      accessToken: accessToken,
      transformRequest(url, type) {
        should(url).endWith(accessToken);
        done();
      },
    }).catch(done);
  });
});

describe('applyStyle without source creation', function () {
  it('leaves vector source untouched when updateSource is false', function (done) {
    const source = new VectorSource({});
    const layer = new VectorLayer({
      source: source,
    });
    const loader = function (extent, resolution, projection, success, failure) {
      fetch(/** @type {string} */ (layer.getSource().getUrl()))
        .then((response) => {
          response.json().then((json) => {
            const features = this.getFormat().readFeatures(json, {
              featureProjection: projection,
            });
            success(
              /** @type {Array<import("ol/Feature").default>} */ (features),
            );
          });
        })
        .catch((error) => {
          failure();
        });
    };
    layer.getSource().setLoader(loader);
    applyStyle(layer, '/fixtures/osm-liberty/style.json', 'openmaptiles', {
      updateSource: false,
    })
      .then(function () {
        try {
          should(layer.getSource()).equal(source);
          should(layer.getSource().getUrl()).be.undefined();
          should(layer.getSource().getAttributions()).be.null();
          should(layer.getSource().loader_).equal(loader);
          should(layer.getStyle()).be.an.instanceOf(Function);
          done();
        } catch (e) {
          done(e);
        }
      })
      .catch(function (e) {
        done(e);
      });
  });
  it('leaves vector tile source untouched when updateSource is false', function (done) {
    const source = new VectorTileSource({});
    const layer = new VectorTileLayer({
      source: source,
    });
    const loader = function (tile, url) {
      tile.setLoader(function (extent, resolution, projection) {
        fetch(url + '?foo=bar').then(function (response) {
          response.arrayBuffer().then(function (data) {
            const format = tile.getFormat();
            const features = format.readFeatures(data, {
              extent: extent,
              featureProjection: projection,
            });
            tile.setFeatures(features);
          });
        });
      });
    };
    layer.getSource().setTileLoadFunction(loader);
    applyStyle(layer, '/fixtures/osm-liberty/style.json', 'openmaptiles', {
      updateSource: false,
    })
      .then(function () {
        try {
          should(layer.getSource()).equal(source);
          should(layer.getSource().getUrls()).be.null();
          should(layer.getSource().getAttributions()).be.null();
          should(layer.getSource().getTileLoadFunction()).equal(loader);
          should(layer.getStyle()).be.an.instanceOf(Function);
          done();
        } catch (e) {
          done(e);
        }
      })
      .catch(function (e) {
        done(e);
      });
  });
  it('uses the layer property of the MVT format', function (done) {
    const layer = new VectorTileLayer();
    applyStyle(layer, '/fixtures/osm-liberty/style.json', 'openmaptiles')
      .then(function () {
        layer.setSource(
          new VectorTileSource({
            format: new MVT({layerName: 'my:layer'}),
          }),
        );
        try {
          const stylefunction = layer.getStyle();
          const style = stylefunction(
            new Feature({
              'my:layer': 'park',
              geometry: new Polygon([
                [0, 0],
                [1, 1],
                [1, 0],
                [0, 0],
              ]),
            }),
            1,
          );
          should(style.length).be.greaterThan(0);
          done();
        } catch (e) {
          done(e);
        }
      })
      .catch(function (e) {
        done(e);
      });
  });
});

describe('applyStyle with non-Canvas2D layers', function () {
  // Layer with a vector source that is neither VectorLayer nor VectorTileLayer
  class CustomLayer extends Layer {
    setStyle(style) {
      this.style_ = style;
    }
    getStyle() {
      return this.style_;
    }
    createRenderer() {
      return null;
    }
  }

  it('applies the style based on a vector tile source', function (done) {
    const layer = new CustomLayer({source: new VectorTileSource({})});
    applyStyle(layer, '/fixtures/osm-liberty/style.json', 'openmaptiles', {
      updateSource: false,
    })
      .then(function () {
        try {
          should(layer.getStyle()).be.an.instanceOf(Function);
          done();
        } catch (e) {
          done(e);
        }
      })
      .catch(done);
  });
  it('applies the style based on a vector source', function (done) {
    const layer = new CustomLayer({source: new VectorSource({})});
    applyStyle(layer, geojsonWfsStyle, 'wfs', {updateSource: false})
      .then(function () {
        try {
          should(layer.getStyle()).be.an.instanceOf(Function);
          done();
        } catch (e) {
          done(e);
        }
      })
      .catch(done);
  });
  it('updates the existing vector tile source', function (done) {
    const source = new VectorTileSource({});
    const layer = new CustomLayer({source: source});
    applyStyle(layer, '/fixtures/osm-liberty/style.json', 'openmaptiles')
      .then(function () {
        try {
          should(layer.getSource()).equal(source);
          should(source.getUrls()).be.an.Array().with.length(1);
          should(source.getTileUrlFunction()([0, 0, 0])).be.a.String();
          should(source.getAttributions()).not.be.null();
          should(layer.getStyle()).be.an.instanceOf(Function);
          done();
        } catch (e) {
          done(e);
        }
      })
      .catch(done);
  });
  it('updates the existing vector source', function (done) {
    const source = new VectorSource({});
    const layer = new CustomLayer({source: source});
    applyStyle(layer, '/fixtures/geojson.json', 'states')
      .then(function () {
        try {
          should(layer.getSource()).equal(source);
          should(source.getUrl()).equal(
            `${location.origin}/fixtures/states.geojson`,
          );
          should(layer.getStyle()).be.an.instanceOf(Function);
          done();
        } catch (e) {
          done(e);
        }
      })
      .catch(done);
  });
  it('rejects when the source is neither vector nor vector tile', function (done) {
    const layer = new CustomLayer({source: new Source({})});
    applyStyle(layer, '/fixtures/osm-liberty/style.json', 'openmaptiles')
      .then(function () {
        done(new Error('Expected rejection'));
      })
      .catch(function (e) {
        try {
          should(e.message).match(/VectorSource or VectorTileSource/);
          done();
        } catch (err) {
          done(err);
        }
      });
  });
  it('rejects a sourceless layer that is not a vector layer', function (done) {
    applyStyle(new CustomLayer({}), '/fixtures/osm-liberty/style.json')
      .then(function () {
        done(new Error('Expected rejection'));
      })
      .catch(function (e) {
        try {
          should(e.message).match(/VectorLayer or VectorTileLayer/);
          done();
        } catch (err) {
          done(err);
        }
      });
  });
});

describe('applyStyle with tile layers', function () {
  // Tile layer that takes a raster style, like ol/layer/WebGLTile
  class StyleableTileLayer extends TileLayer {
    setStyle(style) {
      this.testStyle = style;
    }
    updateStyleVariables(variables) {
      this.testVariables = variables;
    }
  }

  it('applies a hillshade layer as raster style', async function () {
    const layer = new StyleableTileLayer();
    await applyStyle(layer, '/fixtures/raster-dem.json');
    should(layer.testStyle.color[0]).equal('color');
    should(layer.testStyle.variables).be.an.Object();
    should(layer.get('mapbox-source')).equal('dem');
    should(layer.get('mapbox-layers')).eql(['hillshading']);
    should(layer.getSource()).be.instanceof(TileJSON);
  });

  it('selects the hillshade layer by source or layer id', async function () {
    const bySource = new StyleableTileLayer();
    await applyStyle(bySource, '/fixtures/raster-dem.json', 'dem');
    should(bySource.get('mapbox-layers')).eql(['hillshading']);
    const byLayer = new StyleableTileLayer();
    await applyStyle(byLayer, '/fixtures/raster-dem.json', {
      layers: ['hillshading'],
    });
    should(byLayer.get('mapbox-layers')).eql(['hillshading']);
  });

  it('keeps the source of the layer', async function () {
    const source = new TileJSON({url: '/fixtures/tilejson.raster.json'});
    const layer = new StyleableTileLayer({source});
    await applyStyle(layer, '/fixtures/raster-dem.json');
    should(layer.getSource()).equal(source);
    should(layer.testStyle).be.an.Object();
  });

  it('applies a raster layer to a plain tile layer', async function () {
    const layer = new TileLayer();
    await applyStyle(layer, '/fixtures/wms.json', 'states');
    should(layer.get('mapbox-source')).equal('states');
    should(layer.get('mapbox-layers')).eql(['states-wms']);
    should(layer.getSource()).be.instanceof(TileJSON);
  });

  it('does not create a source with updateSource: false', async function () {
    const layer = new StyleableTileLayer();
    await applyStyle(layer, '/fixtures/raster-dem.json', {
      updateSource: false,
    });
    should(layer.getSource()).be.null();
    should(layer.testStyle).be.an.Object();
  });

  it('rejects a style layer that needs another layer type', async function () {
    const layer = new StyleableTileLayer();
    try {
      await applyStyle(layer, '/fixtures/osm-liberty/style.json', ['water']);
    } catch (e) {
      should(e.message).match(/Cannot apply the style to a tile layer/);
      return;
    }
    throw new Error('Expected rejection');
  });
});

describe('applyStyle GeoJSON bbox loader event dispatch', function () {
  let originalFetch;

  beforeEach(function () {
    originalFetch = window.fetch;
  });

  afterEach(function () {
    window.fetch = originalFetch;
    clearPendingRequests();
  });

  function createGeoJSONResponse(id) {
    return new Response(
      JSON.stringify({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            id: id,
            properties: {},
            geometry: {
              type: 'Point',
              coordinates: [0, 0],
            },
          },
        ],
      }),
      {
        status: 200,
        headers: {'Content-Type': 'application/json'},
      },
    );
  }

  it('dispatches source load events correctly for overlapping extents when transformRequest returns Request', function (done) {
    const layer = new VectorLayer();
    const requests = [];
    const pendingResolvers = [];
    const events = [];

    applyStyle(
      layer,
      JSON.parse(JSON.stringify(geojsonWfsStyle)),
      'water_areas',
      {
        transformRequest: function (url, type) {
          if (type === 'GeoJSON') {
            return new Request(url + '&request=true');
          }
        },
      },
    )
      .then(function () {
        const source = layer.getSource();
        source.on('featuresloadstart', function () {
          events.push('start');
        });
        source.on('featuresloadend', function () {
          events.push('end');
        });
        source.on('featuresloaderror', function () {
          done(new Error('Unexpected featuresloaderror event'));
        });

        window.fetch = function (request) {
          const req =
            request instanceof Request ? request : new Request(request);
          requests.push(req.url);
          if (req.url.includes('service=WFS')) {
            return new Promise(function (resolve) {
              pendingResolvers.push(resolve);
            });
          }
          return originalFetch(req);
        };

        const projection = get('EPSG:3857');
        source.loadFeatures([0, 0, 1000, 1000], 1, projection);
        source.loadFeatures([1000, 1000, 2000, 2000], 1, projection);

        // featuresloadstart fires synchronously
        should(events).eql(['start', 'start']);

        // fetch is called via a microtask; wait one tick before checking
        Promise.resolve()
          .then(function () {
            should(pendingResolvers).have.length(2);
            should(requests[0]).match(/request=true/);
            should(requests[1]).match(/request=true/);

            source.once('featuresloadend', function () {
              try {
                should(events).eql(['start', 'start', 'end']);
                source.once('featuresloadend', function () {
                  try {
                    should(events).eql(['start', 'start', 'end', 'end']);
                    done();
                  } catch (e) {
                    done(e);
                  }
                });
                pendingResolvers[1](createGeoJSONResponse('second'));
              } catch (e) {
                done(e);
              }
            });
            pendingResolvers[0](createGeoJSONResponse('first'));
          })
          .catch(done);
      })
      .catch(done);
  });

  it('dispatches source load events correctly for overlapping extents when transformRequest returns Response', function (done) {
    const layer = new VectorLayer();
    const responseResolvers = [];
    const events = [];

    window.fetch = function (request) {
      const req = request instanceof Request ? request : new Request(request);
      if (req.url.includes('service=WFS')) {
        done(
          new Error(
            'GeoJSON requests must not use fetch() when a Response is returned by transformRequest',
          ),
        );
      }
      return originalFetch(req);
    };

    applyStyle(
      layer,
      JSON.parse(JSON.stringify(geojsonWfsStyle)),
      'water_areas',
      {
        transformRequest: function (url, type) {
          if (type === 'GeoJSON') {
            return new Promise(function (resolve) {
              responseResolvers.push(resolve);
            });
          }
        },
      },
    )
      .then(function () {
        const source = layer.getSource();
        source.on('featuresloadstart', function () {
          events.push('start');
        });
        source.on('featuresloadend', function () {
          events.push('end');
        });
        source.on('featuresloaderror', function () {
          done(new Error('Unexpected featuresloaderror event'));
        });

        const projection = get('EPSG:3857');
        source.loadFeatures([0, 0, 1000, 1000], 1, projection);
        source.loadFeatures([1000, 1000, 2000, 2000], 1, projection);

        should(events).eql(['start', 'start']);
        should(responseResolvers).have.length(2);

        source.once('featuresloadend', function () {
          try {
            should(events).eql(['start', 'start', 'end']);
            source.once('featuresloadend', function () {
              try {
                should(events).eql(['start', 'start', 'end', 'end']);
                done();
              } catch (e) {
                done(e);
              }
            });
            responseResolvers[1](createGeoJSONResponse('second'));
          } catch (e) {
            done(e);
          }
        });
        responseResolvers[0](createGeoJSONResponse('first'));
      })
      .catch(done);
  });

  it('dispatches featuresloaderror for overlapping extents when transformRequest returns Request and fetch fails', function (done) {
    const layer = new VectorLayer();
    const pendingRejecters = [];
    const events = [];

    applyStyle(
      layer,
      JSON.parse(JSON.stringify(geojsonWfsStyle)),
      'water_areas',
      {
        transformRequest: function (url, type) {
          if (type === 'GeoJSON') {
            return new Request(url + '&request=true');
          }
        },
      },
    )
      .then(function () {
        const source = layer.getSource();
        source.on('featuresloadstart', function () {
          events.push('start');
        });
        source.on('featuresloadend', function () {
          done(new Error('Unexpected featuresloadend event on failure'));
        });
        source.on('featuresloaderror', function () {
          events.push('error');
        });

        window.fetch = function (request) {
          const req =
            request instanceof Request ? request : new Request(request);
          if (req.url.includes('service=WFS')) {
            return new Promise(function (_resolve, reject) {
              pendingRejecters.push(reject);
            });
          }
          return originalFetch(req);
        };

        const projection = get('EPSG:3857');
        source.loadFeatures([0, 0, 1000, 1000], 1, projection);
        source.loadFeatures([1000, 1000, 2000, 2000], 1, projection);

        // featuresloadstart fires synchronously
        should(events).eql(['start', 'start']);

        // fetch is called via a microtask; wait one tick before checking
        Promise.resolve()
          .then(function () {
            should(pendingRejecters).have.length(2);

            source.once('featuresloaderror', function () {
              try {
                should(events).eql(['start', 'start', 'error']);
                source.once('featuresloaderror', function () {
                  try {
                    should(events).eql(['start', 'start', 'error', 'error']);
                    done();
                  } catch (e) {
                    done(e);
                  }
                });
                pendingRejecters[1](new Error('Network error'));
              } catch (e) {
                done(e);
              }
            });
            pendingRejecters[0](new Error('Network error'));
          })
          .catch(done);
      })
      .catch(done);
  });

  it('dispatches featuresloaderror for overlapping extents when transformRequest returns a non-ok Response', function (done) {
    const layer = new VectorLayer();
    const responseResolvers = [];
    const events = [];

    window.fetch = function (request) {
      const req = request instanceof Request ? request : new Request(request);
      if (req.url.includes('service=WFS')) {
        done(
          new Error(
            'GeoJSON requests must not use fetch() when a Response is returned by transformRequest',
          ),
        );
      }
      return originalFetch(req);
    };

    applyStyle(
      layer,
      JSON.parse(JSON.stringify(geojsonWfsStyle)),
      'water_areas',
      {
        transformRequest: function (url, type) {
          if (type === 'GeoJSON') {
            return new Promise(function (resolve) {
              responseResolvers.push(resolve);
            });
          }
        },
      },
    )
      .then(function () {
        const source = layer.getSource();
        source.on('featuresloadstart', function () {
          events.push('start');
        });
        source.on('featuresloadend', function () {
          done(new Error('Unexpected featuresloadend event on failure'));
        });
        source.on('featuresloaderror', function () {
          events.push('error');
        });

        const projection = get('EPSG:3857');
        source.loadFeatures([0, 0, 1000, 1000], 1, projection);
        source.loadFeatures([1000, 1000, 2000, 2000], 1, projection);

        should(events).eql(['start', 'start']);
        should(responseResolvers).have.length(2);

        source.once('featuresloaderror', function () {
          try {
            should(events).eql(['start', 'start', 'error']);
            source.once('featuresloaderror', function () {
              try {
                should(events).eql(['start', 'start', 'error', 'error']);
                done();
              } catch (e) {
                done(e);
              }
            });
            responseResolvers[1](new Response('Not Found', {status: 404}));
          } catch (e) {
            done(e);
          }
        });
        responseResolvers[0](new Response('Not Found', {status: 404}));
      })
      .catch(done);
  });
});

describe('maxResolution', function () {
  let glStyle;
  beforeEach(function () {
    glStyle = {
      version: 8,
      sources: {
        'foo': {
          tiles: ['/fixtures/{z}-{x}-{y}.vector.pbf'],
          type: 'vector',
          minzoom: 6,
        },
      },
      layers: [
        {
          id: 'mock',
          source: 'foo',
        },
      ],
    };
  });

  it('accepts minZoom from configuration', function (done) {
    const layer = new VectorTileLayer({
      minZoom: 5,
    });
    applyStyle(layer, glStyle)
      .then(function () {
        should(layer.getMaxResolution()).equal(Infinity);
        done();
      })
      .catch(function (e) {
        done(e);
      });
  });

  it('uses minZoom from source', function (done) {
    const layer = new VectorTileLayer();
    applyStyle(layer, glStyle)
      .then(function () {
        should(
          getZoomForResolution(layer.getMaxResolution(), defaultResolutions) +
            1e-12,
        ).eql(6);
        done();
      })
      .catch(function (e) {
        done(e);
      });
  });

  it('but not when tilegrid starts at zoom 0', function (done) {
    glStyle.sources.foo.minzoom = 0;
    const layer = new VectorTileLayer();
    applyStyle(layer, glStyle)
      .then(function () {
        should(layer.getMaxResolution()).equal(Infinity);
        done();
      })
      .catch(function (e) {
        done(e);
      });
  });
});

describe('applyStyle style argument validation', function () {
  const source = 'openmaptiles';
  const layer = new VectorTileLayer();

  it('should handle valid style as JSON', function (done) {
    applyStyle(layer, glStyle, source, 'fixtures/osm-liberty/')
      .then(done)
      .catch(done);
  });

  it('should handle valid style as JSON string', function (done) {
    applyStyle(layer, JSON.stringify(glStyle), source, 'fixtures/osm-liberty/')
      .then(done)
      .catch(done);
  });

  it('should reject invalid style version', function (done) {
    applyStyle(layer, styleInvalidVersion, source, 'fixtures/osm-liberty/')
      .then(function () {
        done(new Error('invalid style version promise should reject'));
      })
      .catch(function (err) {
        done();
      });
  });

  it('should reject invalid ol layer type', function (done) {
    applyStyle(new ImageLayer(), glStyle, source, 'fixtures/osm-liberty/')
      .then(function () {
        done(new Error('invalid ol layer type promise should reject'));
      })
      .catch(function (err) {
        done();
      });
  });

  it('should reject invalid ol layer source type', function (done) {
    applyStyle(
      layer,
      glStyle,
      'natural_earth_shaded_relief',
      'fixtures/osm-liberty/',
    )
      .then(function () {
        done(new Error('invalid ol layer source promise should reject'));
      })
      .catch(function (err) {
        done();
      });
  });
});

describe('applyStyle style validation', function () {
  const source = 'openmaptiles';
  const layer = new VectorTileLayer();

  it('should handle missing sprite', function (done) {
    applyStyle(layer, styleMissingSprite, source, 'fixtures/osm-liberty/')
      .then(done)
      .catch(done);
  });

  it('should handle empty sprite', function (done) {
    applyStyle(layer, styleEmptySprite, source, 'fixtures/osm-liberty/')
      .then(done)
      .catch(done);
  });

  it('should reject invalid sprite URL', function (done) {
    applyStyle(layer, styleInvalidSpriteURL, source, 'fixtures/osm-liberty/')
      .then(function () {
        done(new Error('invalid sprite URL promise should reject'));
      })
      .catch(function (err) {
        done();
      });
  });
});

describe('applyStyle sprite retrieval', function () {
  const source = 'openmaptiles';
  const layer = new VectorTileLayer();

  let origDevicePixelRatio, fetchSpy;
  beforeEach(function () {
    origDevicePixelRatio = self.devicePixelRatio;
    fetchSpy = spy(self, 'fetch');
  });

  afterEach(function () {
    devicePixelRatio = origDevicePixelRatio;
    self.fetch.restore();
  });

  it('should retrieve hires sprite', function (done) {
    devicePixelRatio = 2;
    applyStyle(layer, glStyle, source, 'fixtures/osm-liberty/')
      .then(function () {
        should(fetchSpy.getCall(0).args[0].url).endWith('/osm-liberty@2x.json');
        should(fetchSpy.callCount).be.exactly(1);
        done();
      })
      .catch(function (error) {
        done(error);
      });
  });

  it('should retrieve lores sprite', function (done) {
    devicePixelRatio = 1;
    applyStyle(layer, glStyle, source, 'fixtures/osm-liberty/')
      .then(function () {
        should(fetchSpy.getCall(0).args[0].url).endWith('/osm-liberty.json');
        should(fetchSpy.callCount).be.exactly(1);
        done();
      })
      .catch(function (error) {
        done(error);
      });
  });

  it('should fall through to lores when hires not available and reject on lores not available', function (done) {
    const style = Object.assign({}, glStyle);
    style.sprite =
      window.location.protocol + '//' + window.location.host + '/invalid';

    devicePixelRatio = 2;

    applyStyle(layer, style, source)
      .then(function () {
        done(new Error('should not resolve'));
      })
      .catch(function (error) {
        should(error.message.indexOf('/invalid.json')).be.greaterThan(-1);
        done();
      });
  });

  it('should reject when sprite JSON is not found', function (done) {
    const style = Object.assign({}, glStyle);
    style.sprite = './not-found';

    devicePixelRatio = 1;

    applyStyle(layer, style, source)
      .then(function () {
        done(new Error('sprite JSON not found - promise should reject'));
      })
      .catch(function (err) {
        done();
      });
  });
});

describe('applyStyle functionality', function () {
  it('applies a style function to a layer and resolves promise', function (done) {
    const layer = new VectorTileLayer({
      source: new VectorTileSource({
        tileGrid: createXYZ({tileSize: 512, maxZoom: 22}),
      }),
    });
    should(layer.getStyle()).be.null;
    applyStyle(layer, glStyle, 'openmaptiles', 'fixtures/osm-liberty/').then(
      function () {
        should(layer.getStyle()).be.a.Function();
        done();
      },
    );
  });
});

describe('applyStyle supports transformRequest object', function () {
  it('applies transformRequest to all Vector Tile request types', function (done) {
    const expectedRequestTypes = new Set([
      'Style',
      'Sprite',
      'SpriteImage',
      'Source',
      'Tiles',
    ]);
    const seenRequestTypes = new Set();
    apply(document.createElement('div'), '/fixtures/hot-osm/hot-osm.json', {
      transformRequest: function (url, type) {
        seenRequestTypes.add(type);
        return new Request(url);
      },
    })
      .then(function (map) {
        map.once('rendercomplete', () => {
          should.deepEqual(
            expectedRequestTypes,
            seenRequestTypes,
            `Request types seen by transformRequest: ${Array.from(
              seenRequestTypes,
            )} do not match those expected for a Vector Tile style: ${Array.from(
              expectedRequestTypes,
            )}`,
          );
          done();
        });
        map.setSize([100, 100]);
      })
      .catch(function (error) {
        done(error);
      });
  });
  it('applies async transformRequest to all Vector Tile request types', function (done) {
    const expectedRequestTypes = new Set([
      'Style',
      'Sprite',
      'SpriteImage',
      'Source',
      'Tiles',
    ]);
    const seenRequestTypes = new Set();
    apply(document.createElement('div'), '/fixtures/hot-osm/hot-osm.json', {
      transformRequest: function (url, type) {
        seenRequestTypes.add(type);
        return Promise.resolve(new Request(url));
      },
    })
      .then(function (map) {
        map.once('rendercomplete', () => {
          should.deepEqual(
            expectedRequestTypes,
            seenRequestTypes,
            `Request types seen by transformRequest: ${Array.from(
              seenRequestTypes,
            )} do not match those expected for a Vector Tile style: ${Array.from(
              expectedRequestTypes,
            )}`,
          );
          done();
        });
        map.setSize([100, 100]);
      })
      .catch(function (error) {
        done(error);
      });
  });
  it('applies transformRequest to GeoJSON request types', function (done) {
    const expectedRequestTypes = new Set(['Style', 'GeoJSON']);
    const seenRequestTypes = new Set();
    apply(document.createElement('div'), '/fixtures/geojson.json', {
      transformRequest: function (url, type) {
        seenRequestTypes.add(type);
        return new Request(url);
      },
    })
      .then(function (map) {
        map.once('rendercomplete', () => {
          should.deepEqual(
            expectedRequestTypes,
            seenRequestTypes,
            `Request types seen by transformRequest: ${Array.from(
              seenRequestTypes,
            )} do not match those expected for a GeoJSON style: ${Array.from(
              expectedRequestTypes,
            )}`,
          );
          done();
        });
        map.setSize([100, 100]);
      })
      .catch(function (error) {
        done(error);
      });
  });
  it('applies async transformRequest to GeoJSON request types', function (done) {
    const expectedRequestTypes = new Set(['Style', 'GeoJSON']);
    const seenRequestTypes = new Set();
    apply(document.createElement('div'), '/fixtures/geojson.json', {
      transformRequest: function (url, type) {
        seenRequestTypes.add(type);
        return Promise.resolve(url);
      },
    })
      .then(function (map) {
        map.once('rendercomplete', () => {
          should.deepEqual(
            expectedRequestTypes,
            seenRequestTypes,
            `Request types seen by transformRequest: ${Array.from(
              seenRequestTypes,
            )} do not match those expected for a GeoJSON style: ${Array.from(
              expectedRequestTypes,
            )}`,
          );
          done();
        });
        map.setSize([100, 100]);
      })
      .catch(function (error) {
        done(error);
      });
  });
});
