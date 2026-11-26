"use client";

import { useState } from "react";
import { FormDropdown } from "@/components/FormDropdown";
import { COUNTRY_OPTIONS, countryForCallingCode } from "@/lib/country-calling-codes";

export function CountryCodeField({
  name,
  defaultValue = "+91",
  required = true,
}: {
  name: string;
  defaultValue?: string;
  required?: boolean;
}) {
  const [country, setCountry] = useState<string>(() => countryForCallingCode(defaultValue));
  const selected = COUNTRY_OPTIONS.find((option) => option.value === country) || COUNTRY_OPTIONS[0];

  return (
    <>
      <FormDropdown
        name={`${name}Country`}
        defaultValue={country}
        onValueChange={setCountry}
        options={COUNTRY_OPTIONS.map(({ value, country: countryName, code }) => ({
          value,
          label: `${countryName} (${code})`,
        }))}
        placeholder="Select country"
        required={required}
      />
      <input type="hidden" name={name} value={selected?.code || "+91"} />
    </>
  );
}
