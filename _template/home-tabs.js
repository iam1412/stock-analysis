const tools = document.querySelector('#finance .resources');
const panels = [...tools.querySelectorAll('.mini')];
const tabs = document.createElement('div');
tabs.className = 'tool-tabs';
tabs.setAttribute('role','tablist');
tabs.setAttribute('aria-label','เลือกเครื่องมือการเงิน');
const names = ['ลงทุนรายเดือน','ปันผล','เกษียณ','ภาษี'];
const buttons = panels.map((panel, index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'finance-tab-' + index;
  button.textContent = names[index];
  button.setAttribute('role','tab');
  panel.id = 'finance-panel-' + index;
  panel.setAttribute('role','tabpanel');
  panel.setAttribute('aria-labelledby',button.id);
  button.setAttribute('aria-controls',panel.id);
  tabs.append(button);
  return button;
});
function selectTool(selected) {
  buttons.forEach((button, index) => {
    const active = index === selected;
    button.setAttribute('aria-selected',String(active));
    button.tabIndex = active ? 0 : -1;
    panels[index].hidden = !active;
  });
}
tabs.addEventListener('click',event => {
  const index = buttons.indexOf(event.target);
  if (index >= 0) selectTool(index);
});
tabs.addEventListener('keydown',event => {
  const current = buttons.indexOf(event.target);
  const last = buttons.length - 1;
  const offsets = {ArrowLeft:(current + last) % buttons.length,ArrowRight:(current + 1) % buttons.length,Home:0,End:last};
  if (!Object.hasOwn(offsets,event.key)) return;
  event.preventDefault();
  const index = offsets[event.key];
  selectTool(index);
  buttons[index].focus();
});
tools.before(tabs);
selectTool(0);
