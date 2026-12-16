// Referencia aproximada de distritos de Lima para decir en texto dónde quedó la zona marcada en el mapa
// («cerca de Miraflores»): así quien usa lector de pantalla sabe qué marcó, sin mostrar coordenadas.
// Solo informa: no se guarda ni se envía al backend.
const DISTRICTS: ReadonlyArray<readonly [name: string, latitude: number, longitude: number]> = [
  ['Cercado de Lima', -12.046, -77.043],
  ['Breña', -12.059, -77.051],
  ['Jesús María', -12.076, -77.049],
  ['Lince', -12.084, -77.035],
  ['La Victoria', -12.067, -77.017],
  ['Pueblo Libre', -12.077, -77.064],
  ['Magdalena del Mar', -12.091, -77.071],
  ['San Miguel', -12.077, -77.091],
  ['San Isidro', -12.097, -77.037],
  ['San Borja', -12.101, -77.001],
  ['Miraflores', -12.121, -77.03],
  ['Barranco', -12.149, -77.021],
  ['Santiago de Surco', -12.145, -76.991],
  ['Chorrillos', -12.169, -77.024],
  ['San Juan de Miraflores', -12.157, -76.972],
  ['Villa El Salvador', -12.213, -76.937],
  ['La Molina', -12.087, -76.935],
  ['Ate', -12.025, -76.915],
  ['San Juan de Lurigancho', -11.983, -77.006],
  ['San Martín de Porres', -12.014, -77.075],
  ['Los Olivos', -11.97, -77.073],
  ['Comas', -11.944, -77.062],
];

/** Distrito de referencia más cercano al punto (distancia aproximada, suficiente a escala de ciudad). */
export function nearestDistrict(latitude: number, longitude: number): string {
  // Un grado de longitud mide ~0,976 de uno de latitud a la altura de Lima.
  const distance = ([, lat, lon]: (typeof DISTRICTS)[number]) => (lat - latitude) ** 2 + ((lon - longitude) * 0.976) ** 2;
  return DISTRICTS.reduce((best, district) => (distance(district) < distance(best) ? district : best))[0];
}
