import type { CSSObjectWithLabel, Theme } from "react-select";

interface FilterOption {
  label: string;
}

export const SelectStyles = {
  singleValue: (provided: CSSObjectWithLabel) => ({
    ...provided,
    marginTop: "0.4em",
    marginBottom: "0.4em",
  }),
  option: (styles: CSSObjectWithLabel) => ({
    ...styles,
    cursor: "pointer",
  }),
  control: (styles: CSSObjectWithLabel) => ({
    ...styles,
    cursor: "pointer",
  }),
};

export const HoverSelectStyles = {
  option: (styles: CSSObjectWithLabel) => ({
    ...styles,
    cursor: "pointer",
  }),
  control: (styles: CSSObjectWithLabel) => ({
    ...styles,
    cursor: "pointer",
  }),
};

export const customFilterOptionChamps = (
  option: FilterOption,
  inputValue: string,
) => {
  const normalize = (str: string) =>
    str.toLowerCase().replace(/'/g, "").replace(/\./g, "");
  return normalize(option.label).startsWith(normalize(inputValue));
};

export const customFilterOptionItems = (
  option: FilterOption,
  inputValue: string,
) => {
  const normalize = (str: string) => str.toLowerCase().replace(/'/g, "");
  return normalize(option.label).includes(normalize(inputValue));
};

export const SelectTheme = (theme: Theme) => ({
  ...theme,
  colors: {
    ...theme.colors,
    primary25: "#1e2328", // select hover bg color
    neutral0: "#181a1c", // bg
    primary: "#1e2328", // active border and bg color of select
    neutral20: "#353739",
    primary50: "#353739",
    neutral5: "#1e2328", // active bg color
    neutral10: "#353739", // active border color
    neutral80: "#fff", // text color when typing
  },
});
