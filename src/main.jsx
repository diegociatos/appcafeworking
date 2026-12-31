import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import DialogosHost from "./components/DialogosHost.jsx";
import { StoreProvider } from "./lib/store.jsx";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <StoreProvider>
      <App />
      <DialogosHost />
    </StoreProvider>
  </React.StrictMode>
);
