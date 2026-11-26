import { getCountries, getCountryCallingCode } from "libphonenumber-js";

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export const COUNTRY_OPTIONS = getCountries()
  .map((country) => ({
    value: country,
    country: regionNames.of(country) || country,
    code: `+${getCountryCallingCode(country)}`,
  }))
  .sort((a, b) =>
    a.value === "IN" ? -1 : b.value === "IN" ? 1 : a.country.localeCompare(b.country),
  );

export function countryForCallingCode(code: string) {
  return COUNTRY_OPTIONS.find((country) => country.code === code)?.value || "IN";
}
