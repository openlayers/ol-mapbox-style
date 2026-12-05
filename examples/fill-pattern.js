import olms, {setFeatureState} from 'ol-mapbox-style';
import 'ol/ol.css';

olms('map', 'data/fill-pattern.json').then((map) => {
  const tintInput = /** @type {HTMLInputElement} */ (
    document.getElementById('pattern-tint')
  );
  const tintOutput = /** @type {HTMLOutputElement} */ (
    document.getElementById('pattern-tint-value')
  );
  function updateTint() {
    tintOutput.value = tintInput.value.toUpperCase();
    setFeatureState(
      map,
      {source: 'parcels', id: 'reserve'},
      {tint: tintInput.value},
    );
  }
  tintInput.addEventListener('input', updateTint);
  updateTint();
});
