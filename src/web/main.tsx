import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/familjen-grotesk/500.css";
import "@fontsource/familjen-grotesk/700.css";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "./styles.css";
import { App } from "./App.js";
import { I18n } from "./i18n.js";

createRoot(document.getElementById("root")!).render(<StrictMode><I18n><App /></I18n></StrictMode>);
