import React from "react";
import "@fontsource-variable/manrope";
import {createRoot} from "react-dom/client";
import StartupRouter from "./StartupRouter";
import "./styles.css";
createRoot(document.getElementById("root")!).render(<React.StrictMode><StartupRouter/></React.StrictMode>);
