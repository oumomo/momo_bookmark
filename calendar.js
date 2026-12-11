/* Editable month grid: data is part of dashboard state and JSON backups. */
(() => {
  'use strict';
  const host = document.getElementById('calendarContent');
  const esc = escapeHtml;
  const colors = { green:'绿色', blue:'蓝色', yellow:'黄色', orange:'橙色', red:'红色', purple:'紫色' };
  const key = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  let month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let selected = null;
  let editor = null;
  let resizing = false;
  const data = () => state.calendar;
  const isHex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  const colorDialog = document.createElement('dialog');
  colorDialog.className = 'calendar-dialog';
  document.body.appendChild(colorDialog);
  function openColorPanel() {
    commit();
    const current = selected && cellValue(selected.row,selected.date).color;
    colorDialog.innerHTML = `<h3 id="calendarColorTitle">自由选色</h3><label>选择颜色<input type="color" class="calendar-panel-picker" value="${isHex(current) ? current : '#c9b9e8'}" aria-label="自由选择颜色"></label><label>保存到自定义色块<select aria-label="选择保存位置">${data().customColors.map((color,i) => `<option value="${i}">色块 ${i+1} · ${esc(color)}</option>`).join('')}</select></label><p class="calendar-color-status" role="status"></p><div class="calendar-dialog-actions"><button type="button" class="btn" data-save-color>保存颜色</button><button type="button" class="btn" data-close-color>关闭</button><button type="button" class="btn btn-primary" data-apply-color>应用颜色</button></div>`;
    colorDialog.setAttribute('aria-labelledby','calendarColorTitle');
    const picker = colorDialog.querySelector('input');
    colorDialog.querySelector('[data-save-color]').onclick = () => {
      const index = Number(colorDialog.querySelector('select').value);
      data().customColors[index] = picker.value;
      saveState(); render();
      colorDialog.querySelector('select').options[index].textContent = `色块 ${index+1} · ${picker.value}`;
      colorDialog.querySelector('[role="status"]').textContent = `已保存到自定义色块 ${index+1}`;
    };
    colorDialog.querySelector('[data-apply-color]').onclick = () => {
      if (!selected) { colorDialog.querySelector('[role="status"]').textContent = '请先关闭面板并选中一个格子'; return; }
      applyColor(picker.value); colorDialog.close();
    };
    colorDialog.querySelector('[data-close-color]').onclick = () => colorDialog.close();
    colorDialog.showModal();
  }
  colorDialog.addEventListener('close', () => host.querySelector('.calendar-free-color')?.focus());
  function applyColor(value) {
    commit();
    if (!selected) { showToast('请先选中一个格子'); return; }
    writeCell(selected.row,selected.date,{...cellValue(selected.row,selected.date),color:value});
    saveState(); render();
  }
  const width = date => data().columnWidths[date] || 42;
  const height = row => data().rowHeights[row] || (row === '_days' ? 36 : 48);
  const dates = () => Array.from({length:new Date(month.getFullYear(),month.getMonth()+1,0).getDate()}, (_, i) => key(new Date(month.getFullYear(),month.getMonth(),i+1)));
  function cellValue(row, date) {
    if (row === '_days') {
      const day = data().days[date] || {};
      return {text:day.label || '', color:day.color || '', memo:day.memo || ''};
    }
    if (Object.hasOwn(data().cells[row] || {}, date)) return data().cells[row][date];
    // Older date-range plans are shown in each covered day; editing makes a cell override.
    const events = data().events.filter(event => event.row === row && event.start <= date && event.end >= date);
    return {text:events.map(event => event.title + (event.memo ? '\n'+event.memo : '')).join('\n\n'), color:events[0]?.color || ''};
  }
  function writeCell(row, date, value) {
    if (row === '_days') {
      data().days[date] = {...data().days[date], label:value.text, color:value.color};
    } else {
      data().cells[row] ||= {};
      data().cells[row][date] = {text:value.text, color:value.color};
    }
  }
  function findCell(row, date) {
    return [...host.querySelectorAll('[data-cell]')].find(cell => cell.dataset.row === row && cell.dataset.date === date);
  }
  function select(cell) {
    host.querySelector('.calendar-selected')?.classList.remove('calendar-selected');
    selected = {row:cell.dataset.row, date:cell.dataset.date};
    cell.classList.add('calendar-selected');
    host.querySelector('[data-selection]').textContent = `${selected.date} · ${selected.row === '_days' ? '每日标记' : '第 '+(data().rows.findIndex(row => row.id === selected.row)+1)+' 行'}`;
    host.querySelectorAll('[data-color]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.color === (cellValue(selected.row,selected.date).color || ''))));
  }
  function edit(cell, memo = false) {
    if (editor?.cell === cell) return;
    commit();
    select(cell);
    const {row,date} = selected;
    const value = cellValue(row,date);
    const area = document.createElement('textarea');
    area.className = 'calendar-cell-editor';
    area.value = memo ? (data().days[date]?.memo || '') : value.text;
    area.setAttribute('aria-label', date + (memo ? ' 每日备忘' : ' 格子内容'));
    cell.replaceChildren(area);
    editor = {cell, area, row, date, value, memo};
    area.addEventListener('blur', () => commit());
    area.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.isComposing) return;
      if (event.key === 'Escape') { event.preventDefault(); finish(false); }
      if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); commit(); }
      if (event.key === 'Tab') {
        event.preventDefault();
        const all = [...host.querySelectorAll('[data-cell]')];
        const next = all[all.indexOf(cell) + (event.shiftKey ? -1 : 1)];
        commit();
        if (next) edit(next);
      }
    });
    area.focus();
    area.setSelectionRange(area.value.length, area.value.length);
  }
  function paintCell(cell, row, date) {
    const value = cellValue(row,date);
    cell.className = `calendar-grid-cell ${value.color ? 'cal-'+value.color : ''}${selected?.row === row && selected.date === date ? ' calendar-selected' : ''}`;
    cell.style.backgroundColor = '';
    cell.style.color = '';
    if (isHex(value.color)) {
      cell.style.backgroundColor = value.color;
      const rgb = [1,3,5].map(i => parseInt(value.color.slice(i,i+2),16)/255).map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
      const luminance = .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
      cell.style.color = luminance > .179 ? '#111111' : '#ffffff';
    }
    const label = document.createElement('div');
    label.className = 'calendar-cell-text';
    label.textContent = value.text;
    cell.replaceChildren(label);
    if (row === '_days' && data().days[date]?.memo) {
      const dot = document.createElement('span'); dot.className = 'calendar-memo-dot'; dot.textContent = '●'; cell.appendChild(dot);
    }
    cell.title = [date,value.text,row === '_days' ? data().days[date]?.memo : ''].filter(Boolean).join('\n');
  }
  function finish(save) {
    if (!editor) return;
    const current = editor; editor = null;
    if (save) {
      if (current.memo) data().days[current.date] = {...data().days[current.date], memo:current.area.value};
      else writeCell(current.row,current.date,{...current.value,text:current.area.value});
      saveState();
    }
    paintCell(current.cell,current.row,current.date);
    current.cell.focus();
  }
  function commit() { finish(true); }
  function render() {
    commit();
    const oldScroll = host.querySelector('.calendar-scroll');
    const left = oldScroll?.scrollLeft || 0, top = oldScroll?.scrollTop || 0;
    const days = dates(), today = key(new Date());
    const totalWidth = 100 + days.reduce((sum,date) => sum+width(date),0);
    const rowHtml = (row, index) => `<tr data-grid-row="${esc(row)}" style="height:${height(row)}px"><th class="calendar-row-number" scope="row"><span>${row === '_days' ? '标记' : index+1}</span>${row !== '_days' ? `<button class="calendar-remove-row" data-remove-row="${esc(row)}" title="删除第 ${index+1} 行" aria-label="删除第 ${index+1} 行"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6"/></svg></button>` : ''}<span class="calendar-row-resize" data-resize-row="${esc(row)}" role="separator" tabindex="0" aria-label="调整${row === '_days' ? '标记' : '第 '+(index+1)}行高度" aria-orientation="horizontal"></span></th>${days.map(date => `<td tabindex="0" data-cell data-row="${esc(row)}" data-date="${date}" aria-label="${date} ${row === '_days' ? '每日标记' : '第 '+(index+1)+' 行'}，双击或 Enter 编辑" class="calendar-grid-cell"></td>`).join('')}</tr>`;
    host.innerHTML = `<div class="calendar-toolbar"><button class="btn" data-cal="prev" aria-label="上个月">‹</button><h3>${month.getFullYear()} 年 ${month.getMonth()+1} 月</h3><button class="btn" data-cal="next" aria-label="下个月">›</button><button class="btn" data-cal="today">今天</button><span class="calendar-spacer"></span><button class="btn" data-cal="memo">当日备忘</button><button class="btn btn-primary" data-cal="add">＋新增行</button></div><div class="calendar-grid-tools"><span data-selection>选中格子后设置颜色</span><div class="calendar-swatches"><button data-color="" title="无颜色" aria-label="无颜色" aria-pressed="false">∅</button>${Object.entries(colors).map(([color,label]) => `<button class="cal-${color}" data-color="${color}" aria-label="${label}" title="${label}" aria-pressed="false"></button>`).join('')}</div></div><div class="calendar-scroll"><table class="calendar-table calendar-sheet" style="width:${totalWidth}px;min-width:${totalWidth}px"><colgroup><col style="width:48px">${days.map(date => `<col data-col="${date}" style="width:${width(date)}px">`).join('')}</colgroup><thead><tr><th class="calendar-row-number" scope="col">行</th>${days.map(date => { const day = new Date(date+'T12:00:00'); return `<th class="${[0,6].includes(day.getDay()) ? 'calendar-weekend' : ''} ${date === today ? 'calendar-today' : ''}" scope="col"><div class="calendar-date"><span class="calendar-weekday">${['日','一','二','三','四','五','六'][day.getDay()]}</span><span>${day.getDate()}</span></div><span class="calendar-col-resize" data-resize-col="${date}" role="separator" tabindex="0" aria-label="调整${date}列宽" aria-orientation="vertical"></span></th>`; }).join('')}</tr></thead><tbody>${rowHtml('_days',-1)}${data().rows.map((row,index) => rowHtml(row.id,index)).join('')}</tbody></table></div><p class="calendar-help">双击格子直接输入，Enter 保存，Shift+Enter 换行，Esc 取消。选中格子后点色块换色；拖日期右边界改列宽，拖行号下边界改行高。● 表示有当日备忘；旧版分类内容保留在编号行内。</p>`;
    const swatches = host.querySelector('.calendar-swatches');
    const pickerLabel = document.createElement('button');
    pickerLabel.type = 'button';
    pickerLabel.className = 'calendar-free-color';
    pickerLabel.title = '自由选色与保存颜色';
    pickerLabel.setAttribute('aria-label','打开自由选色面板');
    pickerLabel.textContent = '＋';
    pickerLabel.onclick = openColorPanel;
    swatches.appendChild(pickerLabel);
    const custom = document.createElement('span');
    custom.className = 'calendar-custom-colors';
    custom.innerHTML = '<span>自定义</span>';
    data().customColors.forEach((color,index) => {
      const slot = document.createElement('span'); slot.className = 'calendar-custom-slot';
      const button = document.createElement('button');
      button.dataset.color = color; button.style.backgroundColor = color;
      button.setAttribute('aria-label', `应用自定义颜色 ${index+1}`);
      button.title = `应用颜色 ${color}`;
      slot.append(button); custom.appendChild(slot);
    });
    swatches.appendChild(custom);
    // Editable row headings, separate from day-cell editors.
    host.querySelectorAll('tbody .calendar-row-number').forEach((heading, index) => {
      if (!index) return;
      const row = data().rows[index-1];
      const label = heading.querySelector('span');
      const input = document.createElement('input');
      input.className = 'calendar-row-title';
      input.value = row.name || '';
      input.placeholder = `第 ${index} 行`;
      input.maxLength = 60;
      input.setAttribute('aria-label', `编辑第 ${index} 行标题`);
      input.title = '点击修改行标题';
      input.oninput = () => { row.name = input.value; saveState(); };
      input.onkeydown = event => {
        event.stopPropagation();
        if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); input.blur(); }
      };
      label.replaceWith(input);
    });
    const firstCol = host.querySelector('col');
    firstCol.style.width = '100px';
    host.querySelectorAll('[data-cell]').forEach(cell => paintCell(cell,cell.dataset.row,cell.dataset.date));
    if (selected) { const cell = findCell(selected.row,selected.date); if (cell) select(cell); else selected = null; }
    host.querySelector('.calendar-scroll').scrollLeft = left;
    host.querySelector('.calendar-scroll').scrollTop = top;
    scheduleMasonryRows();
  }
  host.addEventListener('click', event => {
    if (resizing || event.target.closest('[role="separator"]')) return;
    const cell = event.target.closest('[data-cell]');
    if (cell) { select(cell); return; }
    const button = event.target.closest('button');
    if (!button) return;
    commit();
    if (button.hasAttribute('data-color')) {
      if (!selected) { showToast('请先选中一个格子'); return; }
      writeCell(selected.row,selected.date,{...cellValue(selected.row,selected.date),color:button.dataset.color});
      saveState(); render(); return;
    }
    if (button.dataset.removeRow) {
      const id = button.dataset.removeRow;
      const number = data().rows.findIndex(row => row.id === id)+1;
      if (!number) return;
      if (!confirm(`确定删除第 ${number} 行吗？\n这会删除这一行在所有月份中的内容和颜色，以及关联的旧版计划，且无法撤销。`)) return;
      data().rows = data().rows.filter(row => row.id !== id);
      data().events = data().events.filter(event => event.row !== id);
      delete data().cells[id]; delete data().rowHeights[id];
      if (selected?.row === id) selected = null;
      saveState(); render(); return;
    }
    switch (button.dataset.cal) {
      case 'prev': month = new Date(month.getFullYear(),month.getMonth()-1,1); selected = null; break;
      case 'next': month = new Date(month.getFullYear(),month.getMonth()+1,1); selected = null; break;
      case 'today': month = new Date(new Date().getFullYear(),new Date().getMonth(),1); selected = {row:'_days',date:key(new Date())}; break;
      case 'add': data().rows.push({id:crypto.randomUUID(),name:''}); saveState(); break;
      case 'memo': {
        const date = selected?.date || key(new Date());
        const cell = findCell('_days',date);
        if (cell) edit(cell,true); else showToast('请先选择当前月份中的日期');
        return;
      }
      default: return;
    }
    render();
    if (button.dataset.cal === 'today') {
      const header = host.querySelector('.calendar-today');
      if (header) host.querySelector('.calendar-scroll').scrollLeft = Math.max(0,header.offsetLeft-70);
    }
  });
  host.addEventListener('dblclick', event => {
    const cell = event.target.closest('[data-cell]');
    if (cell && !event.target.closest('textarea')) edit(cell,event.target.classList.contains('calendar-memo-dot'));
  });
  // Use native clipboard events so this also works for local-file pages,
  // without asynchronous Clipboard API permissions. Never intercept text editors.
  const clipboardType = 'application/x-momo-calendar-cell+json';
  function clipboardCell(event) {
    if (!(event.target instanceof Element) || event.target.closest('input, textarea, [contenteditable="true"]')) return null;
    return event.target.closest('[data-cell]');
  }
  host.addEventListener('focusin', event => {
    const cell = event.target.closest('[data-cell]');
    if (cell) select(cell);
  });
  host.addEventListener('copy', event => {
    const cell = clipboardCell(event);
    if (!cell || !event.clipboardData) return;
    const value = cellValue(cell.dataset.row,cell.dataset.date);
    const payload = {version:1,text:value.text,color:value.color || ''};
    event.clipboardData.setData('text/plain',payload.text);
    // Plain text remains usable when pasted into other applications.
    try { event.clipboardData.setData(clipboardType,JSON.stringify(payload)); } catch {}
    event.preventDefault();
  });
  host.addEventListener('paste', event => {
    const cell = clipboardCell(event);
    if (!cell || !event.clipboardData) return;
    const types = Array.from(event.clipboardData.types);
    if (!types.includes('text/plain') && !types.includes(clipboardType)) return;
    let value = { ...cellValue(cell.dataset.row,cell.dataset.date),text:event.clipboardData.getData('text/plain') };
    try {
      const payload = JSON.parse(event.clipboardData.getData(clipboardType));
      if (payload?.version === 1 && typeof payload.text === 'string' && (payload.color === '' || Object.hasOwn(colors,payload.color) || isHex(payload.color))) {
        value = {text:payload.text,color:payload.color};
      }
    } catch {}
    event.preventDefault();
    select(cell);
    writeCell(cell.dataset.row,cell.dataset.date,value);
    saveState();
    paintCell(cell,cell.dataset.row,cell.dataset.date);
    select(cell);
  });
  host.addEventListener('keydown', event => {
    if (event.target.closest('textarea')) return;
    const cell = event.target.closest('[data-cell]');
    if (cell && event.key === 'Enter') { event.preventDefault(); edit(cell); }
    const handle = event.target.closest('[role="separator"]');
    if (handle && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) {
      event.preventDefault();
      const delta = ['ArrowLeft','ArrowUp'].includes(event.key) ? -4 : 4;
      if (handle.dataset.resizeCol) data().columnWidths[handle.dataset.resizeCol] = Math.max(36,Math.min(600,width(handle.dataset.resizeCol)+delta));
      else data().rowHeights[handle.dataset.resizeRow] = Math.max(32,Math.min(500,height(handle.dataset.resizeRow)+delta));
      saveState(); render();
      [...host.querySelectorAll('[role="separator"]')].find(el => el.dataset.resizeCol === handle.dataset.resizeCol && el.dataset.resizeRow === handle.dataset.resizeRow)?.focus();
    }
  });
  host.addEventListener('pointerdown', event => {
    const handle = event.target.closest('[role="separator"]');
    if (!handle || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation(); commit();
    resizing = true;
    const col = handle.dataset.resizeCol, row = handle.dataset.resizeRow;
    const origin = col ? event.clientX : event.clientY;
    const initial = col ? width(col) : height(row);
    const table = host.querySelector('table');
    const initialTotal = parseFloat(table.style.width);
    const colElement = col ? [...host.querySelectorAll('col[data-col]')].find(el => el.dataset.col === col) : null;
    const rowElement = row ? [...host.querySelectorAll('tr[data-grid-row]')].find(el => el.dataset.gridRow === row) : null;
    handle.setPointerCapture(event.pointerId);
    let changed = false;
    const move = e => {
      if (e.pointerId !== event.pointerId) return;
      const size = Math.round(Math.max(col ? 36 : 32,Math.min(col ? 600 : 500,initial+(col ? e.clientX : e.clientY)-origin)));
      changed = true;
      if (col) {
        data().columnWidths[col] = size;
        colElement.style.width = size+'px';
        table.style.width = table.style.minWidth = (initialTotal+size-initial)+'px';
      } else { data().rowHeights[row] = size; rowElement.style.height = size+'px'; }
      scheduleMasonryRows();
    };
    const end = e => {
      if (e.pointerId !== event.pointerId) return;
      handle.removeEventListener('pointermove',move);
      handle.removeEventListener('pointerup',end); handle.removeEventListener('pointercancel',end);
      if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
      resizing = false;
      if (changed) saveState();
      render();
    };
    handle.addEventListener('pointermove',move);
    handle.addEventListener('pointerup',end); handle.addEventListener('pointercancel',end);
  });
  window.addEventListener('pagehide',commit);
  document.addEventListener('visibilitychange', () => { if (document.hidden) commit(); });
  window.renderCalendar = () => { commit(); state.calendar = normalizeCalendar(state.calendar); render(); };
  dashboardReady.then(window.renderCalendar);
})();
