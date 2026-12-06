export function tipControl(host, percentages, onChange, initialMinor = 0) {
  const field = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = 'Voluntary tip';
  const choices = document.createElement('div');
  choices.className = 'tip-choices';
  const custom = document.createElement('input');
  custom.setAttribute('aria-label', 'Custom tip in ticket currency');
  custom.inputMode = 'decimal';
  custom.placeholder = '0.00';
  let choice = initialMinor > 0 ? 'custom' : '0';
  custom.hidden = choice !== 'custom';
  if (!custom.hidden) custom.value = (initialMinor / 100).toFixed(2);
  for (const [value, text] of [['0', 'No tip'], ...percentages.map(p => [String(p), p + '%']), ['custom', 'Custom']]) {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = host.id + '-choice';
    radio.value = value;
    radio.checked = value === choice;
    radio.onchange = () => {
      choice = value;
      custom.hidden = choice !== 'custom';
      onChange();
    };
    label.append(radio, text);
    choices.append(label);
  }
  custom.oninput = onChange;
  field.append(legend, choices, custom);
  host.replaceChildren(field);
  return subtotal => {
    if (choice !== 'custom') return Math.floor((subtotal * Number(choice) + 50) / 100);
    const value = custom.value.trim();
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) return null;
    const [whole, fraction=''] = value.split('.');
    return Number(whole)*100 + Number(fraction.padEnd(2,'0'));
  };
}
