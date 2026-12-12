interface Palette {
  readonly paper: string;
  readonly sheet: string;
  readonly ink: string;
  readonly graphite: string;
  readonly rule: string;
  readonly formBorder: string;
  readonly mark: string;
  readonly markDisabled: string;
  readonly alert: string;
}

const light: Palette = {
  paper: "f2f4f1ff",
  sheet: "ffffffff",
  ink: "17201bff",
  graphite: "4b5850ff",
  rule: "7f8d86ff",
  formBorder: "ccd1cfff",
  mark: "1d6a4aff",
  markDisabled: "77a692ff",
  alert: "a3261cff",
};

const dark: Palette = {
  paper: "0f1412ff",
  sheet: "161d19ff",
  ink: "e3e9e5ff",
  graphite: "a0ada6ff",
  rule: "5d6b63ff",
  formBorder: "323c37ff",
  mark: "86cba8ff",
  markDisabled: "59856fff",
  alert: "f0a196ff",
};

function bothModes(style: (palette: Palette) => object) {
  return { lightMode: style(light), darkMode: style(dark) };
}

export const loginStyle = {
  categories: {
    global: { colorSchemeMode: "DYNAMIC" },
  },
  componentClasses: {
    buttons: { borderRadius: 0 },
    divider: bothModes((palette) => ({ borderColor: palette.formBorder })),
    focusState: bothModes((palette) => ({ borderColor: palette.mark })),
    input: {
      borderRadius: 0,
      ...bothModes((palette) => ({
        defaults: { backgroundColor: palette.sheet, borderColor: palette.rule },
        placeholderColor: palette.graphite,
      })),
    },
    inputDescription: bothModes((palette) => ({ textColor: palette.graphite })),
    inputLabel: bothModes((palette) => ({ textColor: palette.ink })),
    link: bothModes((palette) => ({
      defaults: { textColor: palette.mark },
      hover: { textColor: palette.ink },
    })),
    optionControls: bothModes((palette) => ({
      defaults: { backgroundColor: palette.sheet, borderColor: palette.rule },
      selected: {
        backgroundColor: palette.mark,
        foregroundColor: palette.paper,
      },
    })),
    statusIndicator: bothModes((palette) => ({
      error: {
        backgroundColor: palette.sheet,
        borderColor: palette.alert,
        indicatorColor: palette.alert,
      },
    })),
  },
  components: {
    alert: {
      borderRadius: 0,
      ...bothModes((palette) => ({
        error: { backgroundColor: palette.sheet, borderColor: palette.alert },
      })),
    },
    form: {
      borderRadius: 0,
      ...bothModes((palette) => ({
        backgroundColor: palette.sheet,
        borderColor: palette.formBorder,
      })),
    },
    pageBackground: {
      image: { enabled: false },
      ...bothModes((palette) => ({ color: palette.paper })),
    },
    pageText: bothModes((palette) => ({
      headingColor: palette.ink,
      bodyColor: palette.ink,
      descriptionColor: palette.graphite,
    })),
    primaryButton: bothModes((palette) => ({
      defaults: { backgroundColor: palette.mark, textColor: palette.paper },
      hover: { backgroundColor: palette.ink, textColor: palette.paper },
      active: { backgroundColor: palette.ink, textColor: palette.paper },
      disabled: {
        backgroundColor: palette.markDisabled,
        borderColor: palette.markDisabled,
      },
    })),
    secondaryButton: bothModes((palette) => ({
      defaults: {
        backgroundColor: palette.sheet,
        borderColor: palette.rule,
        textColor: palette.ink,
      },
      hover: {
        backgroundColor: palette.sheet,
        borderColor: palette.ink,
        textColor: palette.ink,
      },
      active: {
        backgroundColor: palette.paper,
        borderColor: palette.ink,
        textColor: palette.ink,
      },
    })),
  },
};
