// Where the recordings and the reverse-engineering notes live: the sibling repository Suikoden-Bizhawk-HUD (override with SUIKODEN_HUD).
export const HUD = (
  process.env.SUIKODEN_HUD ?? new URL('../../Suikoden-Bizhawk-HUD', import.meta.url).pathname
).replace(/\/$/, '');
