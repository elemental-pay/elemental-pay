export const el = id => document.getElementById(id);
export function node(tag, content) {
  const item = document.createElement(tag);
  item.textContent = content ?? '';
  return item;
}
export async function api(path, options) {
  const response = await fetch('/demo' + path, options);
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body.error || 'Request failed.');
    error.status = response.status;
    throw error;
  }
  return body;
}
export function anchor(label, href) {
  const link = node('a', label);
  link.href = href;
  return link;
}

