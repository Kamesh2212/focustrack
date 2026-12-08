import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import Mini from "./pages/Mini";
import Pause from "./pages/Pause";
import Account from "./pages/Account";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {window.location.hash.startsWith("#mini") ? (
      <Mini />
    ) : window.location.hash.startsWith("#pause") ? (
      <Pause />
    ) : window.location.hash.startsWith("#account") ? (
      <Account />
    ) : (
      <App />
    )}
  </React.StrictMode>,
);
