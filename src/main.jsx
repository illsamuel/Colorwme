import React from "react";
import { createRoot } from "react-dom/client";
import Colorwme from "./Colorwme.jsx";
import "./index.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Colorwme />
  </React.StrictMode>,
);
