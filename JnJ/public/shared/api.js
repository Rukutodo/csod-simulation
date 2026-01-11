export async function getApi(url) {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) throw await res.json();
  return res;
}
