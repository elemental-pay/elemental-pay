// DOM host for the primitives used by the four vendored Loom v1 contracts.
import registerLabel from './RegisterItemLabel.ir.json' with { type: 'json' };
import statusPill from './StatusPill.ir.json' with { type: 'json' };
import placeFacts from './PlaceFacts.ir.json' with { type: 'json' };
import menuRow from './MenuRow.ir.json' with { type: 'json' };

function value(expression, props) {
  if ('lit' in expression) return expression.lit;
  if ('param' in expression) return props[expression.param];
  if ('not' in expression) return !value(expression.not, props);
  if (expression.op === '!==') return value(expression.l, props) !== value(expression.r, props);
  if ('cond' in expression) return value(value(expression.cond, props) ? expression.then : expression.else, props);
  throw Error('Unsupported Loom expression.');
}

function primitive(spec, props) {
  const view = document.createElement('span');
  view.className = 'loom-' + spec.type;
  const p = Object.fromEntries(Object.entries(spec.props).map(([key, expr]) => [key, value(expr, props)]));
  const style = view.style;
  if (p.color) style.color = 'var(--loom-' + p.color + ')';
  if (p.background) style.background = 'var(--loom-' + p.background + ')';
  if (p.cornerRadius) style.borderRadius = 'var(--loom-radius-' + p.cornerRadius + ')';
  if (p.padding !== undefined) style.padding = p.padding * 4 + 'px';
  if (p.gap !== undefined) style.gap = p.gap * 4 + 'px';
  if (p.width === 'fill') style.width = '100%';
  if (p.align) style.alignItems = p.align;
  switch (spec.type) {
    case 'Text':
      view.textContent = p.content;
      view.dataset.type = p.typography || 'body';
      if (p.align) style.textAlign = p.align;
      break;
    case 'Icon':
      if (p.name !== 'dot') throw Error('Unsupported Loom icon: ' + p.name);
      view.setAttribute('aria-hidden', 'true');
      style.width = style.height = p.size + 'px';
      break;
    case 'Spacer':
      if (p.min) style.minWidth = p.min * 4 + 'px';
      break;
    case 'HStack':
    case 'VStack':
      for (const child of spec.children) {
        if (!child.when || value(child.when, props)) view.append(primitive(child, props));
      }
      break;
    default: throw Error('Unsupported Loom primitive: ' + spec.type);
  }
  return view;
}

function component(contract, props) {
  const root = primitive(contract.root, props);
  root.dataset.loom = contract.name;
  return root;
}

export const RegisterItemLabel = props => component(registerLabel, props);
export const StatusPill = props => component(statusPill, props);
export const PlaceFacts = props => component(placeFacts, props);
export const MenuRow = props => component(menuRow, props);
