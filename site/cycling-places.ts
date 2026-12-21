// Snapshot of public community route counts from Bikemap's GeoNames place pages.
// Each source is https://www.bikemap.net/en/l/<GeoNames ID>/.
// Counts measure routes shared on Bikemap. Unlisted places have no count here.
const cyclingRouteCounts: Readonly<Partial<Record<number, readonly [number, string?]>>> = {
  2147714: [798, "AU:sydney"], // Sydney, Australia
  6354908: [31, "CA:sydney"], // Sydney, Canada
  2154855: [150, "AU:north sydney"], // North Sydney, Australia
  2151650: [39, "AU:richmond:new south wales"], // Richmond, Australia
  2639389: [1321], // Richmond, Greater London
  2063523: [713, "AU:perth"], // Perth, Australia
  2640358: [301, "GB:perth"], // Perth, Scotland
  2158177: [510, "AU:melbourne"], // Melbourne, Australia
  4163971: [21, "US:melbourne"], // Melbourne, Florida
  2174003: [713, "AU:brisbane"], // Brisbane
  2172517: [395, "AU:canberra"], // Canberra
  2078025: [746, "AU:adelaide"], // Adelaide
  2166144: [67, "AU:frankston"], // Frankston
  2146142: [210, "AU:townsville"], // Townsville
  2193733: [539, "NZ:auckland"], // Auckland
  1880252: [154548, "SG:singapore"], // Singapore
  1850147: [3389, "JP:tokyo"], // Tokyo
  2643743: [3876, "GB:london"], // London, England
  6058560: [1076, "CA:london"], // London, Ontario
  2640729: [978, "GB:oxford"], // Oxford, England
  2638077: [995, "GB:sheffield"], // Sheffield
  2988507: [20450, "FR:paris"], // Paris, France
  2759794: [10311, "NL:amsterdam"], // Amsterdam
  2950159: [1738, "DE:berlin"], // Berlin
  5746545: [3006, "US:portland:oregon"], // Portland, Oregon
  4975802: [188, "US:portland:maine"], // Portland, Maine
  5809844: [3700, "US:seattle"], // Seattle
  4180439: [966, "US:atlanta"], // Atlanta
  4671654: [1818, "US:austin"], // Austin
};

export function cyclingRoutesFor(id: number) {
  return cyclingRouteCounts[id]?.[0];
}

export function cyclingRoutesForPostalPlace(name: string, country: string, region: string) {
  const key = `${country}:${name.toLowerCase()}`;
  const regionalKey = `${key}:${region.toLowerCase()}`;
  return Object.values(cyclingRouteCounts).find(entry => entry?.[1] === key || entry?.[1] === regionalKey)?.[0];
}
