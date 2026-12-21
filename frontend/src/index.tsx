import * as React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./styles/index.css";
import NewUser from "./utils/NewUser";

NewUser();

// index.html's description and canonical link are for readers that skip
// JavaScript. Every view sets its own, so these would only contradict them.
document.head
  .querySelectorAll("[data-fallback]")
  .forEach((tag) => tag.remove());

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("#root not found");
}
const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
