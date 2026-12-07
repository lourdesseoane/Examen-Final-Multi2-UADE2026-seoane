/** Crea un elemento: el('button', { class: 'x', onclick: fn }, 'texto', otroElemento) */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (key === 'style') node.style.cssText = value
    else node.setAttribute(key, value === true ? '' : value)
  }
  node.append(...children.filter((c) => c !== null && c !== undefined))
  return node
}
