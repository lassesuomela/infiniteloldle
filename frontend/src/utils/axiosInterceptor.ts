import { toast } from "react-toastify";
import api from "./api";

export const handleResponseError = (error: {
  response: { status: number };
}) => {
  if (error.response && error.response.status === 429) {
    toast.error(
      "Too many requests. Please wait a moment before trying again.",
      {
        toastId: "rate-limit-error",
        autoClose: 5000,
      },
    );
  }
  return Promise.reject(error);
};

const setupAxiosInterceptors = () => {
  const interceptorId = api.interceptors.response.use(
    (response) => response,
    handleResponseError,
  );
  return () => api.interceptors.response.eject(interceptorId);
};

export default setupAxiosInterceptors;
