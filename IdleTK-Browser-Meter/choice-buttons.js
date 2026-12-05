function choiceButton(value, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.value = value;
  button.textContent = label;
  return button;
}

function pressedChoice(group) {
  return group.querySelector('button[aria-pressed="true"]')?.value;
}

function pressChoice(group, value) {
  for (const button of group.children) {
    button.setAttribute('aria-pressed', String(button.value === value));
  }
}

function bindChoiceButtons(group, change) {
  group.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button?.parentElement !== group || button.getAttribute('aria-pressed') === 'true') return;
    pressChoice(group, button.value);
    change(button.value);
  });
}
