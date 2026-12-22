// Tiny global toast bus. Call toast("Saved!") from anywhere; <Toaster /> renders them.
let nextId = 1;

export function toast(message, type = "info", options = {}) {
  window.dispatchEvent(
    new CustomEvent("wee-toast", {
      detail: { id: nextId++, message, type, duration: options.duration ?? 3200 },
    })
  );
}

toast.success = (message, options) => toast(message, "success", options);
toast.error = (message, options) => toast(message, "error", options);
toast.info = (message, options) => toast(message, "info", options);

// Pull a readable message out of an axios error.
export function errorMessage(err, fallback = "Something went wrong. Please try again.") {
  // Server errors carry { error }; socket/ack failures carry a readable Error.message.
  if (err?.response?.data?.error) return err.response.data.error;
  if (!err?.response && err?.message && !/^Request failed|^Network Error$/.test(err.message)) return err.message;
  return fallback;
}
