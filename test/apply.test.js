import brightV9 from 'mapbox-gl-styles/styles/bright-v9.json';
import Feature from 'ol/Feature.js';
import Map from 'ol/Map.js';
import View from 'ol/View.js';
import {containsExtent} from 'ol/extent.js';
import Point from 'ol/geom/Point.js';
import LayerGroup from 'ol/layer/Group.js';
import TileLayer from 'ol/layer/Tile.js';
import VectorLayer from 'ol/layer/Vector.js';
import VectorTileLayer from 'ol/layer/VectorTile.js';
import {METERS_PER_UNIT, get as getProjection, toLonLat} from 'ol/proj.js';
import {register} from 'ol/proj/proj4.js';
import RenderEvent from 'ol/render/Event.js';
import RasterSource from 'ol/source/Raster.js';
import TileSource from 'ol/source/Tile.js';
import VectorSource from 'ol/source/Vector.js';
import VectorTileSource from 'ol/source/VectorTile.js';
import proj4 from 'proj4';
import should from 'should';
import {
  apply,
  applyBackground,
  getFeatureState,
  getLayer,
  setFeatureState,
} from '../src/index.js';
import {defaultResolutions, getZoomForResolution} from '../src/util.js';
import backgroundNoneStyle from './fixtures/background-none.json';
import backgroundStyle from './fixtures/background.json';
import {createObserver} from './util.test.js';
delete brightV9.sprite;

describe('ol-mapbox-style', function () {
  before(function () {
    proj4.defs(
      'EPSG:31287',
      'PROJCS["MGI / Austria Lambert",GEOGCS["MGI",DATUM["Militar-Geographische_Institut",SPHEROID["Bessel 1841",6377397.155,299.1528128,AUTHORITY["EPSG","7004"]],AUTHORITY["EPSG","6312"]],PRIMEM["Greenwich",0,AUTHORITY["EPSG","8901"]],UNIT["degree",0.0174532925199433,AUTHORITY["EPSG","9122"]],AUTHORITY["EPSG","4312"]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["latitude_of_origin",47.5],PARAMETER["central_meridian",13.3333333333333],PARAMETER["standard_parallel_1",49],PARAMETER["standard_parallel_2",46],PARAMETER["false_easting",400000],PARAMETER["false_northing",400000],UNIT["metre",1,AUTHORITY["EPSG","9001"]],AXIS["Northing",NORTH],AXIS["Easting",EAST],AUTHORITY["EPSG","31287"]]',
    );
    register(proj4);
  });

  describe('apply', function () {
    let target;

    beforeEach(function () {
      target = document.createElement('div');
    });

    it('called with a url, returns a promise which resolves with an ol.Map as argument', function (done) {
      apply(target, './fixtures/hot-osm/hot-osm.json')
        .then(function (map) {
          should(map).be.instanceof(Map);
          map.setTarget(undefined);
          done();
        })
        .catch(function (error) {
          done(error);
        });
    });

    it('lets a disposed map, its layers and its style be garbage collected', async function () {
      should(window.gc).be.a.Function();
      const collected = new Set();
      const registry = new FinalizationRegistry((kind) => collected.add(kind));
      // Keeps the map and style out of this function's scope.
      async function applyAndDispose() {
        const glStyle = {
          version: 8,
          sources: {
            geojson: {
              type: 'geojson',
              data: {type: 'FeatureCollection', features: []},
            },
          },
          layers: [{id: 'fill', type: 'fill', source: 'geojson'}],
        };
        const map = await apply(document.createElement('div'), glStyle);
        registry.register(map, 'map');
        registry.register(getLayer(map, 'fill'), 'layer');
        registry.register(glStyle, 'style');
        map.dispose();
      }
      await applyAndDispose();
      for (let i = 0; i < 10 && collected.size < 3; ++i) {
        window.gc();
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      should([...collected].sort()).eql(['layer', 'map', 'style']);
    });

    it('called with a json, rejects when a TileJSON url is invalid', function (done) {
      fetch('./fixtures/hot-osm/hot-osm.json').then(function (response) {
        response.json().then(function (json) {
          json.sources.osm.url = 'invalid';

          apply(target, json)
            .then(function (map) {
              should(map).be.instanceof(Map);
              done(new Error('Should not resolve'));
            })
            .catch(function (err) {
              should(err.message).be.exactly(
                'Error accessing data for source osm',
              );
              done();
            });
        });
      });
    });

    it('supports feature-state (map)', function () {
      return apply(target, './fixtures/hot-osm/hot-osm.json').then(
        function (map) {
          setFeatureState(map, {id: '1', source: 'osm'}, {hover: true});
          should(getFeatureState(map, {id: '1', source: 'osm'})).be.eql({
            hover: true,
          });
        },
      );
    });

    it('adds a background layer', function (done) {
      apply(target, brightV9)
        .then(function (map) {
          should(map).be.instanceof(Map);
          const layer = map.getLayers().item(0);
          should(layer).be.instanceof(VectorLayer);
          should(layer.getSource().getFeatures()).have.length(0);
          should(layer.getBackground()).be.a.Function();
          done();
        })
        .catch(done);
    });

    it('adds a layer with a style function', function (done) {
      apply(target, brightV9)
        .then(function (map) {
          should(map).be.instanceof(Map);
          const layer = map.getLayers().item(1);
          should(layer).be.instanceof(VectorTileLayer);
          should(layer.getStyle()).be.a.Function();
          done();
        })
        .catch(done);
    });

    describe('raster sources', function () {
      let map;
      beforeEach(function (done) {
        map = new Map({target});
        apply(map, './fixtures/wms.json').then(() => done());
      });

      it('handles raster sources', function () {
        const osm = map.getLayers().item(1);
        const wms = map.getLayers().item(2);
        should(osm.get('mapbox-layers')).eql(['osm']);
        should(wms.get('mapbox-layers')).eql(['states-wms']);
        const tileGrid = osm.getSource().getTileGrid();
        const tileUrlFunction = osm.getSource().getTileUrlFunction();
        const extent = [-1e7, -1e7, 1e7, 1e7];
        const urls = [];
        tileGrid.forEachTileCoord(extent, 1, function (tileCoord) {
          urls.push(tileUrlFunction(tileCoord));
        });
        should(urls).eql([
          'https://a.tile.openstreetmap.org/1/0/0.png',
          'https://b.tile.openstreetmap.org/1/0/1.png',
          'https://c.tile.openstreetmap.org/1/1/0.png',
          'https://a.tile.openstreetmap.org/1/1/1.png',
        ]);
        should(osm.getSource().getAttributions()({extent: extent})[0]).equal(
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors.',
        );
        should(wms.getSource().getTileGrid().getTileSize()).eql(256);
        should(wms.getSource().getTileGrid().getMaxZoom()).eql(12);
      });

      it('handles raster layer opacity when raster-opacity is set', function () {
        const wms = map.getLayers().item(2);
        const wmsLayer = map
          .get('mapbox-style')
          .layers.find((l) => l.id === 'states-wms');
        wmsLayer.paint['raster-opacity'] = 0.5;
        wms.dispatchEvent({type: 'prerender', frameState: {viewState: {}}});
        should(wms.getOpacity()).eql(0.5);
      });

      it('lets OpenLayers handle raster opacity when raster-opacity is not set', function () {
        const osm = map.getLayers().item(1);
        osm.setOpacity(0.5);
        osm.dispatchEvent({type: 'prerender', frameState: {viewState: {}}});
        should(osm.getOpacity()).eql(0.5);
      });

      it('interpolates raster sources by default', function () {
        const osm = map.getLayers().item(1);
        should(osm.getSource().getInterpolate()).be.true();
      });

      it('disables interpolation when raster-resampling is nearest', function (done) {
        const nearestTarget = document.createElement('div');
        const style = {
          version: 8,
          sources: {
            osm: {
              type: 'raster',
              tileSize: 256,
              tiles: ['https://a.tile.openstreetmap.org/{z}/{x}/{y}.png'],
            },
          },
          layers: [
            {
              id: 'osm',
              type: 'raster',
              source: 'osm',
              paint: {'raster-resampling': 'nearest'},
            },
          ],
        };
        apply(nearestTarget, style)
          .then((nearestMap) => {
            const osm = nearestMap.getLayers().item(0);
            should(osm.getSource().getInterpolate()).be.false();
            done();
          })
          .catch(done);
      });
    });

    describe('raster-dem sources', function () {
      let map;
      this.beforeEach(function (done) {
        apply(target, './fixtures/raster-dem.json').then((olMap) => {
          map = olMap;
          done();
        });
      });

      it('handles raster-dem sources', function () {
        const rasterDem = map.getLayers().item(0);
        should(rasterDem.get('mapbox-layers')).eql(['hillshading']);
        should(rasterDem.getSource()).be.instanceof(RasterSource);
      });

      describe('with raster styles', function () {
        const proto = /** @type {any} */ (TileLayer.prototype);
        const names = ['setStyle'];
        let original;
        beforeEach(function () {
          original = names.map((name) =>
            Object.getOwnPropertyDescriptor(proto, name),
          );
          proto.setStyle = function (style) {
            this.testStyle = style;
          };
        });
        afterEach(function () {
          names.forEach((name, i) => {
            if (original[i]) {
              Object.defineProperty(proto, name, original[i]);
            } else {
              delete proto[name];
            }
          });
        });

        it('shades with the tile layer style', async function () {
          const olMap = await apply(
            document.createElement('div'),
            './fixtures/raster-dem.json',
          );
          const hillshade = /** @type {any} */ (olMap.getLayers().item(0));
          should(hillshade).be.instanceof(TileLayer);
          should(hillshade.get('mapbox-layers')).eql(['hillshading']);
          should(hillshade.testStyle.color[0]).equal('color');
        });

        it('falls back to a Raster source when rendered with Canvas 2D', async function () {
          const olMap = await apply(
            document.createElement('div'),
            './fixtures/raster-dem.json',
          );
          const tileLayer = olMap.getLayers().item(0);
          const context = document.createElement('canvas').getContext('2d');
          tileLayer.dispatchEvent(
            new RenderEvent('prerender', undefined, undefined, context),
          );
          await new Promise((resolve) => setTimeout(resolve));
          const hillshade = /** @type {any} */ (olMap.getLayers().item(0));
          should(hillshade).not.equal(tileLayer);
          should(hillshade.getSource()).be.instanceof(RasterSource);
          should(hillshade.get('mapbox-layers')).eql(['hillshading']);
        });
      });
    });

    it('handles geojson sources', function (done) {
      apply(target, './fixtures/geojson.json')
        .then(function (map) {
          const layer = map.getAllLayers()[1];
          const source = layer.getSource();
          should(source).be.instanceof(VectorSource);
          should(layer.getStyle()).be.a.Function();
          done();
        })
        .catch(done);
    });

    it('handles geojson wfs sources with bbox loadingstrategy', function (done) {
      const map = new Map({target});
      apply(map, './fixtures/geojson-wfs.json', {
        transformRequest: (src, type) => {
          if (src.includes('bbox')) {
            try {
              const layer = map
                .getAllLayers()
                .find((x) => x.get('mapbox-source') === 'water_areas');
              const source = layer.getSource();
              const url = new URL(src);
              const bbox = url.searchParams.get('bbox').split(',');
              should(bbox).have.length(4);
              should(source).be.instanceof(VectorSource);
              should(layer.getStyle()).be.a.Function();
              done();
            } catch (e) {
              done(e);
            }
          }
        },
      })
        .then((map) => map.setSize([100, 100]))
        .catch(done);
    });

    describe('geojson', function () {
      let originalFetch, map;
      let requests;

      beforeEach(function () {
        target.style.width = '100px';
        target.style.height = '100px';
        document.body.appendChild(target);
        map = new Map({target});
        originalFetch = fetch;
        requests = [];
        window.fetch = (request) => {
          if (request instanceof Request === false) {
            request = new Request(request);
          }
          requests.push(request.url);
          return request.url.endsWith('geojson-wfs.json')
            ? originalFetch(request)
            : originalFetch('./fixtures/states.geojson');
        };
      });

      afterEach(function () {
        document.body.removeChild(target);
        window.fetch = originalFetch;
        requests = null;
      });

      it('handles geojson wfs sources with bbox loadingstrategy and custom projection', function (done) {
        fetch('./fixtures/geojson-wfs.json')
          .then(function (response) {
            return response.json();
          })
          .then(function (style) {
            style.sources.water_areas.data =
              style.sources.water_areas.data.replace('3857', '4326');
            apply(map, style, {
              projection: 'EPSG:4326',
              transformRequest: (src, type) => {
                if (src.includes('bbox')) {
                  try {
                    const layer = map
                      .getAllLayers()
                      .find((x) => x.get('mapbox-source') === 'water_areas');
                    const source = layer.getSource();
                    const url = new URL(src);
                    const bbox = url.searchParams
                      .get('bbox')
                      .split(',')
                      .map(Number);
                    should(
                      containsExtent(
                        getProjection('EPSG:4326').getExtent(),
                        bbox,
                      ),
                    ).be.true();
                    should(source).be.instanceof(VectorSource);
                    should(layer.getStyle()).be.a.Function();
                    done();
                  } catch (e) {
                    done(e);
                  }
                }
              },
            }).catch(done);
          });
      });

      it('handles geojson wfs sources with bbox loadingstrategy & transformRequest', function (done) {
        apply(map, './fixtures/geojson-wfs.json', {
          transformRequest: (urlStr, type) => {
            if (type === 'GeoJSON') {
              const url = new URL(urlStr + '&transformRequest=true');
              return new Request(url);
            }
          },
        }).catch(done);
        map.once('loadend', function () {
          try {
            const layer = map
              .getAllLayers()
              .find((x) => x.get('mapbox-source') === 'water_areas');
            const url = new URL(requests[requests.length - 1]);
            should(url.searchParams.get('transformRequest')).be.equal('true');
            should(layer.getSource()).be.instanceof(VectorSource);
            should(layer.getStyle()).be.a.Function();
            done();
          } catch (e) {
            done(e);
          }
        });
      });

      describe('failed requests', function () {
        beforeEach(function () {
          window.fetch = (request) => {
            if (request instanceof Request === false) {
              request = new Request(request);
            }
            if (request.url.endsWith('.json')) {
              return originalFetch(request);
            }
            requests.push(request.url);
            return Promise.resolve(new Response('', {status: 500}));
          };
        });

        /**
         * Renders the map a few times after the first load error and returns
         * the number of data requests.
         * @param {string} styleUrl Style url.
         * @return {Promise<number>} Number of data requests.
         */
        function countRequestsAfterError(styleUrl) {
          return apply(map, styleUrl).then(
            () =>
              new Promise((resolve, reject) => {
                const source = map
                  .getAllLayers()
                  .find(
                    (layer) =>
                      layer.get('mapbox-source') &&
                      layer.getSource() instanceof VectorSource,
                  )
                  .getSource();
                source.once('featuresloaderror', () => {
                  let frames = 10;
                  const render = () => {
                    map.renderSync();
                    if (--frames > 0) {
                      setTimeout(render, 10);
                    } else {
                      resolve(requests.length);
                    }
                  };
                  render();
                });
                setTimeout(() => reject(new Error('no load error')), 2000);
              }),
          );
        }

        it('does not repeat failed requests for geojson sources', function () {
          return countRequestsAfterError('./fixtures/geojson.json').then(
            (count) => should(count).equal(1),
          );
        });

        it('does not repeat failed requests for geojson sources with bbox loadingstrategy', function () {
          return countRequestsAfterError('./fixtures/geojson-wfs.json').then(
            (count) => should(count).equal(1),
          );
        });
      });
    });

    it('sets the correct GeoJON data projection for custom projections', function (done) {
      const epsg31287 = getProjection('EPSG:31287');
      epsg31287.setExtent([
        121983.868598955, 285075.189779654, 694938.749394035, 575854.254725608,
      ]);
      const geojson = {
        'type': 'FeatureCollection',
        'features': [
          {
            'type': 'Feature',
            'geometry': {
              'type': 'Polygon',
              'coordinates': [
                [
                  [610433.51, 363256.87],
                  [610419.23, 363289.19],
                  [610414.18, 363305.62],
                  [610405.04, 363307.77],
                  [610346.98, 363324.42],
                  [610341.5, 363275.4],
                  [610423.22, 363261.54],
                  [610433.51, 363256.87],
                ],
              ],
            },
          },
        ],
      };
      apply(
        target,
        {
          'version': 8,
          'sources': {
            'bird': {
              'type': 'geojson',
              'data': geojson,
            },
          },
          'layers': [
            {
              'id': 'bird',
              'type': 'fill',
              'source': 'bird',
              'paint': {
                'fill-color': 'red',
              },
            },
          ],
        },
        {projection: 'EPSG:31287'},
      )
        .then(function (map) {
          const source = map.getLayers().item(0).getSource();
          should(source.getFormat().readProjectionFromObject(geojson)).eql(
            epsg31287,
          );
          done();
        })
        .catch(function (err) {
          done(err);
        });
    });

    it('handles geojson sources with inline GeoJSON', function (done) {
      const map = new Map({target: target});
      map.getLayers().once('add', function (e) {
        const layer = e.element;
        const source = layer.getSource();
        should(source).be.instanceof(VectorSource);
        should(source.getFeatures()).have.length(100);
        should(layer.getStyle()).be.a.Function();
        done();
      });

      apply(map, './fixtures/geojson-inline.json');
    });

    it('handles raster sources from TileJSON', function (done) {
      apply(target, './fixtures/tilejson.json')
        .then(function (map) {
          const source = map.getLayers().item(1).getSource();
          should(source).be.instanceof(TileSource);
          const tileGrid = source.getTileGrid();
          should(tileGrid.getMaxZoom()).equal(8);
          done();
        })
        .catch(done);
    });

    it('handles raster sources with tms scheme', function (done) {
      apply(target, {
        version: 8,
        sources: {
          'raster-tms': {
            type: 'raster',
            tiles: [
              'https://ahocevar.com/geoserver/gwc/service/tms/1.0.0/topp:states@EPSG%3A900913@pbf/{z}/{x}/{y}.png',
            ],
            tileSize: 256,
            scheme: 'tms',
          },
        },
        layers: [
          {
            id: 'raster-tms',
            type: 'raster',
            source: 'raster-tms',
          },
        ],
      })
        .then(function (map) {
          const source = map.getLayers().item(0).getSource();
          should(source.tileJSON_.tiles[0]).be.equal(
            'https://ahocevar.com/geoserver/gwc/service/tms/1.0.0/topp:states@EPSG%3A900913@pbf/{z}/{x}/{-y}.png',
          );
          done();
        })
        .catch(done);
    });

    it('handles vector sources from TileJSON', function (done) {
      apply(target, './fixtures/hot-osm/hot-osm.json')
        .then(function (map) {
          const center = toLonLat(map.getView().getCenter());
          should(center[0]).be.approximately(8.54806714892635, 1e-8);
          should(center[1]).be.approximately(47.37180823552663, 1e-8);
          should(map.getView().getZoom()).equal(12.241790506353492);
          should(map.getView().getResolution()).equal(
            defaultResolutions[0] / Math.pow(2, 12.241790506353492),
          );
          const layer = map.getLayers().item(1);
          const source = layer.getSource();
          should(source).be.instanceof(VectorTileSource);
          should(layer.getStyle()).be.a.Function();
          done();
        })
        .catch(done);
    });

    it('shares one source between the layers of a vector or geojson source', async function () {
      for (const [styleUrl, LayerType] of [
        ['./fixtures/hot-osm/hot-osm.json', VectorTileLayer],
        ['./fixtures/geojson.json', VectorLayer],
      ]) {
        const glStyle = await fetch(styleUrl).then((response) =>
          response.json(),
        );
        // A background layer in the middle splits the source into two layers.
        glStyle.layers.splice(3, 0, {
          id: 'split',
          type: 'background',
          paint: {'background-opacity': 0},
        });
        const map = await apply(document.createElement('div'), glStyle, {
          styleUrl,
        });
        const layers = map
          .getLayers()
          .getArray()
          .filter(
            (layer) => layer instanceof LayerType && layer.get('mapbox-source'),
          );
        should(layers.length).equal(2);
        should(layers[0].getSource()).equal(layers[1].getSource());
        map.dispose();
      }
    });

    it('handles vector sources with tms scheme', function (done) {
      apply(target, {
        version: 8,
        sources: {
          'vector-tms': {
            type: 'vector',
            tiles: [
              'https://ahocevar.com/geoserver/gwc/service/tms/1.0.0/topp:states@EPSG%3A900913@pbf/{z}/{x}/{y}.pbf',
            ],
            tileSize: 256,
            scheme: 'tms',
          },
        },
        layers: [
          {
            id: 'states',
            type: 'fill',
            source: 'vector-tms',
            'source-layer': 'states',
            paint: {
              'fill-color': 'red',
            },
          },
        ],
      })
        .then(function (map) {
          const source = map.getLayers().item(0).getSource();
          should(source.getUrls()[0]).be.equal(
            'https://ahocevar.com/geoserver/gwc/service/tms/1.0.0/topp:states@EPSG%3A900913@pbf/{z}/{x}/{-y}.pbf',
          );
          done();
        })
        .catch(done);
    });

    it('creates a view with default resolutions', function (done) {
      apply(target, './fixtures/hot-osm/hot-osm.json')
        .then(function (map) {
          should(map.getView().getMaxResolution()).eql(defaultResolutions[0]);
          done();
        })
        .catch(function (err) {
          done(err);
        });
    });

    it('creates a view with default resolutions and non-standard projection', function (done) {
      apply(
        target,
        {
          version: 8,
          center: [16, 48],
          zoom: 14,
          sources: {
            'wms-source': {
              type: 'raster',
              tiles: ['{bbox-epsg-4326}'],
            },
          },
          layers: [
            {
              id: 'wms-layer',
              type: 'raster',
              source: 'wms-source',
            },
          ],
        },
        {
          projection: 'EPSG:4326',
        },
      )
        .then(function (map) {
          should(map.getView().getProjection().getCode()).eql('EPSG:4326');
          should(map.getView().getCenter()).eql([16, 48]);
          should(map.getView().getZoom()).eql(14);
          should(map.getView().getMaxResolution()).eql(
            defaultResolutions[0] / METERS_PER_UNIT.degrees,
          );
          done();
        })
        .catch(function (err) {
          done(err);
        });
    });

    it('creates a view with default resolutions for a map with an undefined view', function (done) {
      apply(
        new Map({
          target: target,
        }),
        './fixtures/hot-osm/hot-osm.json',
      )
        .then(function (map) {
          should(map.getView().getMaxResolution()).eql(defaultResolutions[0]);
          done();
        })
        .catch(function (err) {
          done(err);
        });
    });

    it('maintains incomplete view config when configured with a map', function (done) {
      apply(
        new Map({
          target: target,
          view: new View({
            maxZoom: 11,
          }),
        }),
        './fixtures/hot-osm/hot-osm.json',
      )
        .then(function (map) {
          should(map.getView().getMaxZoom()).eql(11);
          done();
        })
        .catch(function (err) {
          done(err);
        });
    });

    describe('raster sources and layers', function () {
      let context;

      beforeEach(function () {
        context = {
          'version': 8,
          'name': 'states-wms',
          'sources': {
            'states': {
              'type': 'raster',
              'maxzoom': 12,
              'tileSize': 256,
              'tiles': [
                'https://ahocevar.com/geoserver/gwc/service/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&FORMAT=image/png&SRS=EPSG:900913&LAYERS=topp:states&STYLES=&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}',
              ],
            },
            'hillshading': {
              'type': 'raster',
              'tileSize': 1024,
              'url': 'fixtures/tilejson.raster.json',
            },
          },
          'layers': [
            {
              'id': 'states-wms',
              'source': 'states',
              'type': 'raster',
              'layout': {
                'visibility': 'none',
              },
            },
            {
              'id': 'hillshading',
              'source': 'hillshading',
              'type': 'raster',
            },
          ],
        };
      });

      it('creates the correct tile grid for raster sources', function (done) {
        apply(target, context)
          .then(function (map) {
            const statesSource = map.getLayers().item(0).getSource();
            const statesTileGrid = statesSource.getTileGrid();
            should(statesTileGrid.getTileSize()).eql(256);
            should(statesTileGrid.getExtent()).eql([
              -20037508.342789244, -20037508.342789244, 20037508.342789244,
              20037508.342789244,
            ]);
            should(statesTileGrid.getOrigin()).eql([
              -20037508.342789244, 20037508.342789244,
            ]);
            should(statesTileGrid.getMinZoom()).eql(0);
            should(statesTileGrid.getMaxZoom()).eql(12);

            const hillshadingSource = map.getLayers().item(1).getSource();
            const hillshadingTileGrid = hillshadingSource.getTileGrid();
            should(hillshadingTileGrid.getTileSize()).eql(1024);
            should(hillshadingTileGrid.getResolution(0)).eql(
              (2 * 20037508.342789244) / 1024,
            );
            should(hillshadingTileGrid.getMinZoom()).eql(0);
            should(hillshadingTileGrid.getMaxZoom()).eql(20);

            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('uses minzoom and maxzoom of the style over the TileJSON', function (done) {
        context.sources.hillshading.minzoom = 2;
        context.sources.hillshading.maxzoom = 14;
        apply(target, context)
          .then(function (map) {
            const tileGrid = map.getLayers().item(1).getSource().getTileGrid();
            should(tileGrid.getMinZoom()).eql(2);
            should(tileGrid.getMaxZoom()).eql(14);
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('respects a maxzoom of 0', function (done) {
        context.sources.hillshading.maxzoom = 0;
        apply(target, context)
          .then(function (map) {
            const tileGrid = map.getLayers().item(1).getSource().getTileGrid();
            should(tileGrid.getMaxZoom()).eql(0);
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('uses the tileSize of the TileJSON when the source has none', function (done) {
        delete context.sources.hillshading.tileSize;
        context.sources.hillshading.url = 'fixtures/tilejson.raster-512.json';
        apply(target, context)
          .then(function (map) {
            const tileGrid = map.getLayers().item(1).getSource().getTileGrid();
            should(tileGrid.getTileSize()).eql(512);
            should(tileGrid.getResolution(0)).eql(
              (2 * 20037508.342789244) / 512,
            );
            const extent = tileGrid.getTileCoordExtent([1, 1, 0]);
            should(extent[0]).be.approximately(0, 1e-6);
            should(extent[1]).be.approximately(0, 1e-6);
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('correctly replaces extent template with tile extent', function (done) {
        apply(target, context)
          .then(function (map) {
            const statesSource = map.getLayers().item(0).getSource();
            should(
              statesSource.getTileUrlFunction()(
                [0, 0, 0],
                1,
                map.getView().getProjection(),
              ),
            ).eql(
              'https://ahocevar.com/geoserver/gwc/service/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&FORMAT=image/png&SRS=EPSG:900913&LAYERS=topp:states&STYLES=&WIDTH=256&HEIGHT=256&BBOX=-20037508.342789244,-20037508.342789244,20037508.342789244,20037508.342789244',
            );
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('creates the correct tile grid for custom projections', function (done) {
        apply(target, context, {projection: 'EPSG:4326'})
          .then(function (map) {
            const statesSource = map.getLayers().item(0).getSource();
            const statesTileGrid = statesSource.getTileGrid();
            should(statesTileGrid.getTileSize()).eql(256);
            should(statesTileGrid.getExtent()).eql([-180, -90, 180, 90]);
            should(statesTileGrid.getOrigin()).eql([-180, 90]);
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('correctly replaces extent template with tile extent for custom projections', function (done) {
        context.sources.states.tiles = [
          'https://ahocevar.com/geoserver/gwc/service/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&FORMAT=image/png&SRS=EPSG:4326&LAYERS=topp:states&STYLES=&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-4326}',
        ];
        apply(target, context, {projection: 'EPSG:4326'})
          .then(function (map) {
            const statesSource = map.getLayers().item(0).getSource();
            should(
              statesSource.getTileUrlFunction()(
                [0, 0, 0],
                1,
                map.getView().getProjection(),
              ),
            ).eql(
              'https://ahocevar.com/geoserver/gwc/service/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&FORMAT=image/png&SRS=EPSG:4326&LAYERS=topp:states&STYLES=&WIDTH=256&HEIGHT=256&BBOX=-180,-270,180,90',
            );
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('limits layer minzoom to source minzoom', function (done) {
        context.sources.states.minzoom = 10;
        apply(target, context)
          .then(function (map) {
            should(
              getZoomForResolution(
                map.getLayers().item(0).getMaxResolution(),
                defaultResolutions,
              ) + 1e-12,
            ).eql(9);
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('respects layer minzoom and maxzoom', function (done) {
        context.layers[0].minzoom = 10;
        context.layers[0].maxzoom = 12;
        apply(target, context)
          .then(function (map) {
            should(
              getZoomForResolution(
                map.getLayers().item(0).getMaxResolution(),
                defaultResolutions,
              ) + 1e-12,
            ).eql(10);
            should(map.getLayers().item(0).getMinResolution()).eql(
              defaultResolutions[12],
            );
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('respects fractional layer minzoom and maxzoom', function (done) {
        context.layers[0].minzoom = 10.5;
        context.layers[0].maxzoom = 12.5;
        apply(target, context)
          .then(function (map) {
            should(map.getLayers().item(0).getMaxResolution()).greaterThan(
              defaultResolutions[11],
            );
            should(map.getLayers().item(0).getMaxResolution()).lessThan(
              defaultResolutions[10],
            );
            should(map.getLayers().item(0).getMinResolution()).greaterThan(
              defaultResolutions[13],
            );
            should(map.getLayers().item(0).getMinResolution()).lessThan(
              defaultResolutions[12],
            );
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('limits layer minzoom for geojson sources', function (done) {
        apply(target, './fixtures/geojson-wfs.json')
          .then(function (map) {
            const layer = map.getAllLayers()[1];
            should(
              getZoomForResolution(
                layer.getMaxResolution(),
                defaultResolutions,
              ) + 1e-12,
            ).eql(5);
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('handles visibility', function (done) {
        apply(target, context)
          .then(function (map) {
            should(map.getLayers().item(0).get('visible')).be.false();
            should(map.getLayers().item(1).get('visible')).be.true();
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('calls transformRequest', function (done) {
        let calledForRasterSource = false;
        apply(target, context, {
          transformRequest: function (url, type) {
            if (type === 'Tiles') {
              calledForRasterSource = true;
            }
          },
        })
          .then(function (map) {
            map.once('rendercomplete', () => {
              try {
                should(calledForRasterSource).be.true();
                done();
              } catch (e) {
                done(e);
              }
            });
            map.setSize([100, 100]);
          })
          .catch(done);
      });
    });

    describe('vector sources and layers', function () {
      let context;

      beforeEach(function () {
        context = {
          'version': 8,
          'name': 'osm',
          'sources': {
            'osm': {
              'type': 'vector',
              'bounds': [-180, -85.0511, 180, 85.0511],
              'minzoom': 0,
              'maxzoom': 20,
              'tiles': [
                'https://osm-lambda.tegola.io/v1/maps/osm/{z}/{x}/{y}.pbf',
              ],
            },
          },
          'layers': [
            {
              'id': 'airports',
              'type': 'fill',
              'source': 'osm',
              'source-layer': 'transport_areas',
              'minzoom': 12,
              'maxzoom': 23,
              'filter': ['all', ['==', 'type', 'apron']],
              'layout': {
                'visibility': 'visible',
              },
              'paint': {
                'fill-color': 'rgba(221, 221, 221, 1)',
              },
            },
            {
              'id': 'landuse_areas_z7',
              'type': 'fill',
              'source': 'osm',
              'source-layer': 'landuse_areas',
              'minzoom': 7,
              'maxzoom': 10,
              'filter': [
                'all',
                ['in', 'type', 'forest', 'wood', 'nature_reserve'],
              ],
              'layout': {
                'visibility': 'visible',
              },
              'paint': {
                'fill-color': 'rgba(178, 194, 157, 1)',
              },
            },
          ],
        };
      });

      it('creates the correct tile grid for vector sources', function (done) {
        apply(target, context)
          .then(function (map) {
            const source = map.getLayers().item(0).getSource();
            const tileGrid = source.getTileGrid();
            should(tileGrid.getTileSize()).eql(512);
            should(tileGrid.getExtent()).eql([
              -20037508.342789244, -20037471.205137074, 20037508.342789244,
              20037471.205137093,
            ]);
            should(tileGrid.getOrigin()).eql([
              -20037508.342789244, 20037508.342789244,
            ]);
            should(tileGrid.getMinZoom()).eql(0);
            should(tileGrid.getMaxZoom()).eql(20);
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('limits layer minzoom to source minzoom', function (done) {
        context.sources.osm.minzoom = 8;
        apply(target, context)
          .then(function (map) {
            should(
              getZoomForResolution(
                map.getLayers().item(0).getMaxResolution(),
                defaultResolutions,
              ) + 1e-12,
            ).eql(8);
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('limits layer minzoom to TileJSON source minzoom', function (done) {
        const osm = context.sources.osm;
        osm.minzoom = 8;
        context.sources.osm = {
          type: 'vector',
          url: 'data:text/plain;charset=UTF-8,' + JSON.stringify(osm),
        };
        apply(target, context)
          .then(function (map) {
            should(
              getZoomForResolution(
                map.getLayers().item(0).getMaxResolution(),
                defaultResolutions,
              ) + 1e-12,
            ).eql(8);
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('respects layer minzoom and maxzoom', function (done) {
        apply(target, context)
          .then(function (map) {
            should(
              getZoomForResolution(
                map.getLayers().item(0).getMaxResolution(),
                defaultResolutions,
              ) + 1e-12,
            ).eql(7);
            should(map.getLayers().item(0).getMinResolution()).eql(
              defaultResolutions[23],
            );
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });

      it('ignores source for background layer', function (done) {
        context.layers.unshift({
          id: 'background',
          type: 'background',
          source: 'osm', // this is invalid, so we want to ignore it
          paint: {
            'background-color': 'rgba(255, 0, 0, 1)',
          },
        });
        apply(target, context)
          .then(function (map) {
            should(map.getLayers().getLength()).eql(2);
            const layer = map.getLayers().item(0);
            should(layer.get('mapbox-layers')).eql(['background']);
            should(layer.get('mapbox-source')).be.undefined();
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });
    });

    describe('layer stacking', function () {
      let context;

      beforeEach(function () {
        context = {
          'version': 8,
          'name': 'osm',
          'sources': {
            'osm': {
              'type': 'vector',
              'bounds': [-180, -85.0511, 180, 85.0511],
              'minzoom': 0,
              'maxzoom': 20,
              'tiles': [
                'https://osm-lambda.tegola.io/v1/maps/osm/{z}/{x}/{y}.pbf',
              ],
            },
            'hillshading': {
              'type': 'raster',
              'tileSize': 1024,
              'url': 'fixtures/tilejson.raster.json',
            },
          },
          'layers': [
            {
              'id': 'airports',
              'type': 'fill',
              'source': 'osm',
              'source-layer': 'transport_areas',
              'minzoom': 12,
              'maxzoom': 23,
              'filter': ['all', ['==', 'type', 'apron']],
              'layout': {
                'visibility': 'visible',
              },
              'paint': {
                'fill-color': 'rgba(221, 221, 221, 1)',
              },
            },
            {
              'id': 'hillshading',
              'type': 'raster',
              'source': 'hillshading',
            },
            {
              'id': 'landuse_areas_z7',
              'type': 'fill',
              'source': 'osm',
              'source-layer': 'landuse_areas',
              'minzoom': 7,
              'maxzoom': 10,
              'filter': [
                'all',
                ['in', 'type', 'forest', 'wood', 'nature_reserve'],
              ],
              'layout': {
                'visibility': 'visible',
              },
              'paint': {
                'fill-color': 'rgba(178, 194, 157, 1)',
              },
            },
          ],
        };
      });

      it('creates the correct layer stack', function (done) {
        apply(target, context)
          .then(function (map) {
            const stack = map.getAllLayers().map(function (layer) {
              return layer.get('mapbox-layers');
            });
            should(stack[0]).eql(['airports']);
            should(stack[1]).eql(['hillshading']);
            should(stack[2]).eql(['landuse_areas_z7']);
            done();
          })
          .catch(function (err) {
            done(err);
          });
      });
    });
  });

  describe('applyBackground', function () {
    let map;
    beforeEach(function () {
      map = new Map({
        target: document.createElement('div'),
        view: new View({
          center: [0, 0],
          zoom: 0,
        }),
      });
      map.setSize([100, 100]);
    });
    afterEach(function () {
      map.setTarget(null);
    });

    it('applies a background for a map', function (done) {
      applyBackground(map, backgroundStyle)
        .then(function () {
          should(map.getLayers().item(0).getBackground()(1)).be.exactly(
            'rgba(248,244,240,0.75)',
          );
          done();
        })
        .catch(done);
    });
    it('applies a background for a layer group', function (done) {
      const layerGroup = new LayerGroup();
      applyBackground(layerGroup, backgroundStyle)
        .then(function () {
          should(layerGroup.getLayers().item(0).getBackground()(1)).be.exactly(
            'rgba(248,244,240,0.75)',
          );
          done();
        })
        .catch(done);
    });
    it('applies a background to a layer', function (done) {
      const layer = new VectorTileLayer({
        source: new VectorTileSource({}),
      });
      applyBackground(layer, backgroundStyle)
        .then(function () {
          should(layer.getBackground()(1)).eql('rgba(248,244,240,0.75)');
          done();
        })
        .catch(done);
    });
    it('renders the background with the layer renderer', async function () {
      await applyBackground(map, backgroundStyle);
      map.renderSync();
      const containers = map.getViewport().querySelector('.ol-layers').children;
      should(containers.length).equal(1);
      should(
        /** @type {HTMLElement} */ (containers[0]).style.backgroundColor,
      ).equal('rgba(248, 244, 240, 0.75)');
    });
    it('ignores background if layout: {visibility: "none"} (with map)', function () {
      applyBackground(map, backgroundNoneStyle);
      const layer = new VectorLayer({
        opacity: 0.5,
        source: new VectorSource({
          features: [new Feature(new Point([0, 0]))],
        }),
      });
      map.addLayer(layer);
      let backgroundColor;
      layer.on('postrender', function (e) {
        backgroundColor = Array.from(e.context.getImageData(0, 0, 1, 1).data);
      });
      map.renderSync();
      should(backgroundColor).eql([0, 0, 0, 0]);
    });
    it('ignores background if layout: {visibility: "none"} (with a layer)', function () {
      const layer = new VectorTileLayer({
        source: new VectorTileSource({}),
      });
      map.addLayer(layer);
      applyBackground(layer, backgroundNoneStyle);
      let backgroundColor;
      layer.on('postrender', function (e) {
        backgroundColor = Array.from(e.context.getImageData(0, 0, 1, 1).data);
      });
      map.renderSync();
      should(backgroundColor).eql([0, 0, 0, 0]);
    });
    it('works with a glStyle url', function (done) {
      applyBackground(map, './fixtures/background.json')
        .then(function () {
          try {
            should(map.getLayers().item(0).getBackground()(1)).be.exactly(
              'rgba(248,244,240,0.75)',
            );
            done();
          } catch (e) {
            done(e);
          }
        })
        .catch(done);
    });
  });

  describe('Font loading', function () {
    let target;

    function createFontStyle(webfonts, font) {
      return {
        version: 8,
        metadata: {'ol:webfonts': webfonts},
        sources: {
          test: {
            type: 'geojson',
            data: {
              type: 'FeatureCollection',
              features: [],
            },
          },
        },
        layers: [
          {
            id: 'test',
            type: 'symbol',
            source: 'test',
            layout: {
              'text-field': 'test',
              'text-font': [font],
            },
          },
        ],
      };
    }

    beforeEach(function () {
      target = document.createElement('div');
      const stylesheets = document.querySelectorAll('link[rel=stylesheet]');
      stylesheets.forEach(function (stylesheet) {
        stylesheet.remove();
      });
    });

    it('loads fonts from a style', async function () {
      const map = await apply(
        target,
        createFontStyle(
          'https://fonts.openmaptiles.org/{font-family}/{fontweight}{-fontstyle}.css',
          'Open Sans Regular',
        ),
      );
      const getStyle = map.getAllLayers()[0].getStyle();
      getStyle(new Feature(new Point([0, 0])), 1);
      await createObserver(1);
      const stylesheets = document.querySelectorAll('link[rel=stylesheet]');
      should(stylesheets.length).eql(1);
      should(stylesheets.item(0).href).eql(
        'https://fonts.openmaptiles.org/open-sans/400.css',
      );
    });

    it('resolves a relative webfonts template against the style url', async function () {
      const map = await apply(
        target,
        // a font not loaded by the other tests yet
        createFontStyle(
          '../fonts/{font-family}/{fontweight}{-fontstyle}.css',
          'Open Sans Light',
        ),
        {styleUrl: 'https://example.com/styles/basic/style.json'},
      );
      const getStyle = map.getAllLayers()[0].getStyle();
      getStyle(new Feature(new Point([0, 0])), 1);
      await createObserver(1);
      const stylesheets = document.querySelectorAll('link[rel=stylesheet]');
      should(stylesheets.length).eql(1);
      should(stylesheets.item(0).href).eql(
        'https://example.com/styles/fonts/open-sans/300.css',
      );
    });

    it('loads fonts from the webfonts option', function (done) {
      apply(
        target,
        {
          version: 8,
          sources: {
            test: {
              type: 'geojson',
              data: {
                type: 'FeatureCollection',
                features: [],
              },
            },
          },
          layers: [
            {
              id: 'test',
              type: 'symbol',
              source: 'test',
              layout: {
                'text-field': 'test',
                'text-font': ['Open Sans Bold'],
              },
            },
          ],
        },
        {
          webfonts:
            'https://fonts.openmaptiles.org/{font-family}/{fontweight}{-fontstyle}.css',
        },
      )
        .then(async function (map) {
          const getStyle = map.getAllLayers()[0].getStyle();
          getStyle(new Feature(new Point([0, 0])), 1);
          await createObserver(1);
          const stylesheets = document.querySelectorAll('link[rel=stylesheet]');
          should(stylesheets.length).eql(1);
          should(stylesheets.item(0).href).eql(
            'https://fonts.openmaptiles.org/open-sans/700.css',
          );
          done();
        })
        .catch(function (err) {
          done(err);
        });
    });
  });
});
