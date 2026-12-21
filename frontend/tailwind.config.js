import forms from "@tailwindcss/forms";
import containerQueries from "@tailwindcss/container-queries";

export default {
            darkMode: "class",
            content: ["./index.html", "./src/**/*.{js,jsx}"],
            plugins: [forms, containerQueries],
            theme: {
                extend: {
                    "colors": {
                        "surface-variant": "#e2e2e2",
                        "on-secondary-container": "#fffbff",
                        "surface-container-highest": "#e2e2e2",
                        "on-secondary-fixed": "#410001",
                        "tertiary-container": "#da8a36",
                        "outline-variant": "#bcc9cc",
                        "inverse-primary": "#55d7ed",
                        "on-primary-fixed": "#001f24",
                        "on-secondary-fixed-variant": "#930005",
                        "primary": "#006876",
                        "on-tertiary-container": "#502b00",
                        "on-primary-fixed-variant": "#004e59",
                        "primary-container": "#00acc1",
                        "secondary-fixed-dim": "#ffb4a9",
                        "on-secondary": "#ffffff",
                        "surface-container": "#eeeeee",
                        "on-background": "#1a1c1c",
                        "surface-dim": "#dadada",
                        "secondary": "#b81311",
                        "on-surface": "#1a1c1c",
                        "error": "#ba1a1a",
                        "on-primary-container": "#003a42",
                        "surface-tint": "#006876",
                        "on-error": "#ffffff",
                        "primary-fixed": "#9eefff",
                        "surface-container-lowest": "#ffffff",
                        "secondary-fixed": "#ffdad5",
                        "primary-fixed-dim": "#55d7ed",
                        "tertiary-fixed-dim": "#ffb875",
                        "outline": "#6d797c",
                        "on-tertiary-fixed-variant": "#6b3b00",
                        "surface-bright": "#f9f9f9",
                        "on-tertiary-fixed": "#2d1600",
                        "surface": "#f9f9f9",
                        "secondary-container": "#dc3128",
                        "error-container": "#ffdad6",
                        "background": "#f9f9f9",
                        "tertiary": "#8d4f00",
                        "on-tertiary": "#ffffff",
                        "on-surface-variant": "#3d494b",
                        "surface-container-high": "#e8e8e8",
                        "tertiary-fixed": "#ffdcc0",
                        "inverse-surface": "#2f3131",
                        "surface-container-low": "#f3f3f3",
                        "on-primary": "#ffffff",
                        "on-error-container": "#93000a",
                        "inverse-on-surface": "#f1f1f1"
                    },
                    "borderRadius": {
                        "DEFAULT": "0.125rem",
                        "lg": "0.25rem",
                        "xl": "0.5rem",
                        "full": "0.75rem"
                    },
                    "spacing": {
                        "unit": "4px",
                        "margin-mobile": "16px",
                        "max-width": "1280px",
                        "gutter": "24px",
                        "margin-desktop": "40px"
                    },
                    "fontFamily": {
                        "display-lg-mobile": ["Montserrat"],
                        "body-lg": ["Montserrat"],
                        "button-text": ["Montserrat"],
                        "body-md": ["Montserrat"],
                        "headline-md": ["Montserrat"],
                        "display-lg": ["Montserrat"],
                        "label-technical": ["JetBrains Mono"]
                    },
                    "fontSize": {
                        "display-lg-mobile": ["32px", { "lineHeight": "38px", "letterSpacing": "-0.01em", "fontWeight": "800" }],
                        "body-lg": ["18px", { "lineHeight": "28px", "fontWeight": "400" }],
                        "button-text": ["14px", { "lineHeight": "16px", "fontWeight": "700" }],
                        "body-md": ["16px", { "lineHeight": "24px", "fontWeight": "400" }],
                        "headline-md": ["24px", { "lineHeight": "32px", "fontWeight": "700" }],
                        "display-lg": ["48px", { "lineHeight": "56px", "letterSpacing": "-0.02em", "fontWeight": "800" }],
                        "label-technical": ["14px", { "lineHeight": "20px", "letterSpacing": "0.05em", "fontWeight": "500" }]
                    }
                },
            },
        };
