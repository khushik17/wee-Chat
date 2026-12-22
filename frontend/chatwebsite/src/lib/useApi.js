import { useMemo } from "react";
import axios from "axios";
import { useAuth } from "@clerk/clerk-react";
import API_URL from "../config/api";

// Authenticated calls to our backend: api.get("/memes", { params }), api.post("/like", body)...
export function useApi() {
  const { getToken } = useAuth();

  return useMemo(() => {
    const request = async (method, url, data, config = {}) => {
      const token = await getToken();
      return axios({
        method,
        url: `${API_URL}${url}`,
        data,
        ...config,
        headers: { Authorization: `Bearer ${token}`, ...(config.headers || {}) },
      });
    };
    return {
      get: (url, config) => request("get", url, undefined, config),
      post: (url, data, config) => request("post", url, data, config),
      put: (url, data, config) => request("put", url, data, config),
    };
  }, [getToken]);
}
