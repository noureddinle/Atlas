import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppProviders } from "./app/providers.js";
import { CheckoutPage } from "./pages/checkout.js";
import { DashboardPage } from "./pages/dashboard.js";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing root element");
createRoot(root).render(
  <StrictMode>
    <AppProviders>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/c/:token" element={<CheckoutPage />} />
          <Route
            path="*"
            element={
              <main className="p-8">
                <h1>Page not found</h1>
              </main>
            }
          />
        </Routes>
      </BrowserRouter>
    </AppProviders>
  </StrictMode>,
);
