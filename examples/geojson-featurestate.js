import olms, {setFeatureState} from 'ol-mapbox-style';
import 'ol/ol.css';

const styleUrl = 'data/geojson.json';

fetch(styleUrl)
  .then((response) => response.json())
  .then((glStyle) => {
    glStyle.layers.push({
      'id': 'state-hover',
      'type': 'fill',
      'source': 'states',
      'paint': {
        'fill-color': 'red',
        'fill-opacity': [
          'case',
          ['boolean', ['feature-state', 'hover'], false],
          0.5,
          0,
        ],
      },
    });
    return olms('map', glStyle, {styleUrl: styleUrl});
  })
  .then((map) => {
    let hoveredStateId = null;
    map.on('pointermove', function (evt) {
      const features = map.getFeaturesAtPixel(evt.pixel);
      const stateId = features.length > 0 ? features[0].getId() : null;
      if (stateId === hoveredStateId) {
        return;
      }
      if (hoveredStateId !== null) {
        setFeatureState(map, {source: 'states', id: hoveredStateId}, null);
      }
      if (stateId !== null) {
        setFeatureState(map, {source: 'states', id: stateId}, {hover: true});
      }
      hoveredStateId = stateId;
    });
  });
