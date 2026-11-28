export const extendedColor = {
  action: {
    primary: "#7A3040",
  },
  brand: {
    deep: "#5B1728",
  },
  surface: {
    accent: "#13445A",
    default: "#FFFFFF",
    subtle: "#F8F2EC",
  },
  status: {
    info: "#4D6395",
    success: "#347A5B",
    "success-surface": "#E7F3EC",
    warning: "#C26B2D",
    "warning-surface": "#FFF0E1",
    error: "#A84545",
    "info-surface": "#E9EDF7",
  },
  auth: {
    ivory: "#FEF4E8",
    charcoal: "#2C2C2C",
  },
  background: {
    canvas: "#FBF7F1",
  },
  text: {
    primary: "#182331",
    secondary: "#64717C",
  },
  border: {
    default: "#E7DED5",
  },
} as const;

export type ExtendedColor = typeof extendedColor;

export type ExtendedColorToken = {
  [Group in keyof ExtendedColor]: `${Group & string}/${keyof ExtendedColor[Group] & string}`;
}[keyof ExtendedColor];

export type ExtendedColorValue = {
  [Group in keyof ExtendedColor]: ExtendedColor[Group][keyof ExtendedColor[Group]];
}[keyof ExtendedColor];
