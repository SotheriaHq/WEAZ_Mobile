/** First value of an Expo Router search param (a repeated param is an array). */
export const readMarketSectionParam = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;
