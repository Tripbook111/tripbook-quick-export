import React from "react";
import { createRoot } from "react-dom/client";
import { ServerGate } from "./components/ServerGate";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ServerGate />
  </React.StrictMode>,
);
