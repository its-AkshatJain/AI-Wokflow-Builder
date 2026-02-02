"use client";

import { Toaster } from "react-hot-toast";

/**
 * Toast provider - renders toast container.
 * Must be included once in the app layout.
 */
export function ToastProvider() {
  return (
    <Toaster
      position="top-right"
      gutter={10}
      toastOptions={{
        duration: 5000,
      }}
    />
  );
}
