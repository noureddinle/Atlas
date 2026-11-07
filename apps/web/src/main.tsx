import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { CheckoutPage } from "./pages/checkout.js";
import { DashboardPage } from "./pages/dashboard.js";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing root element");
createRoot(root).render(
  <StrictMode>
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
  </StrictMode>,
);
