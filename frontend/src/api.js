const API_URL = import.meta.env.VITE_API_BASE_URL;

export async function apiRequest(path) {
  const response = await fetch(API_URL + path);

  if (!response.ok) {
    throw new Error("Something went wrong");
  }

  return await response.json();
}
