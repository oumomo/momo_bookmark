const Notebook = (() => {
  const legacyInbox = 'inbox';
  const text = value => typeof value === 'string' ? value : '';
  const titleOf = note => note.title.trim() || '未命名笔记';
  const defaultSort = 'updated-desc';
  const titleOrder = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
  const noteSorts = {
    'created-desc': (a, b) => b.createdAt - a.createdAt,
    'created-asc': (a, b) => a.createdAt - b.createdAt,
    'updated-desc': (a, b) => b.updatedAt - a.updatedAt,
    'updated-asc': (a, b) => a.updatedAt - b.updatedAt,
    'title-asc': (a, b) => titleOrder.compare(titleOf(a), titleOf(b)),
    'title-desc': (a, b) => titleOrder.compare(titleOf(b), titleOf(a))
  };
  const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const safeLink = value => /^https?:\/\/[^\s]+$/i.test(value) ? value : '';
  const imageData = value => /^data:image\/(?:png|jpeg|webp|gif|avif);base64,[a-z0-9+/=]+$/i.test(value);
  const pdfData = value => /^JVBERi[0-3][A-Za-z0-9+/]*={0,2}$/.test(value) && value.length % 4 === 0;
  const tagsOf = value => [...new Set(value.split(/[,，]/).map(tag => tag.trim().replace(/^#+\s*/, '')).filter(Boolean))];
  const documentTags = new Set('P DIV BR H1 H2 H3 H4 BLOCKQUOTE PRE CODE STRONG B EM I U S STRIKE UL OL LI A SPAN MARK IMG HR TABLE THEAD TBODY TR TH TD FONT'.split(' '));
  const fontSizes = ['', '10px', '13px', '16px', '18px', '24px', '32px', '48px'];
  const fontSizeKeywords = ['xx-small', 'x-small', 'small', 'medium', 'large', 'x-large', 'xx-large', 'xxx-large'];
  const paragraphBlocks = 'p,div,h1,h2,h3,h4,blockquote,pre,li,td,th';

  function taskButton(checked) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.notebookTask = String(checked);
    button.contentEditable = 'false';
    button.setAttribute('role', 'checkbox');
    button.setAttribute('aria-checked', String(checked));
    button.setAttribute('aria-label', '待办事项');
    button.textContent = checked ? '☑' : '☐';
    return button;
  }

  // Rebuild pasted and backed-up documents with only the formatting we support.
  function cleanDocument(source, keepAttachments = true) {
    if (typeof source === 'string') {
      const template = document.createElement('template');
      template.innerHTML = source;
      source = template.content;
    }
    const result = document.createElement('div');
    function copy(nodes, onto) {
      for (const node of nodes) {
        if (node.nodeType === Node.TEXT_NODE) {
          onto.append(node.data);
          continue;
        }
        if (node.nodeType !== Node.ELEMENT_NODE || /^(SCRIPT|STYLE|IFRAME|OBJECT|SVG|MATH|TEMPLATE)$/i.test(node.tagName)) continue;
        if (node.tagName === 'BUTTON' && node.hasAttribute('data-notebook-task')) {
          onto.append(taskButton(node.dataset.notebookTask === 'true'));
          continue;
        }
        if (!documentTags.has(node.tagName)) {
          copy(node.childNodes, onto);
          continue;
        }
        const element = document.createElement(node.tagName === 'FONT' ? 'span' : node.tagName);
        if (node.tagName === 'A') {
          const pdf = node.getAttribute('data-notebook-pdf');
          if (keepAttachments && pdf && pdfData(pdf)) {
            element.dataset.notebookPdf = pdf;
            element.href = '#';
            element.contentEditable = 'false';
            element.textContent = node.textContent.trim() || '附件.pdf';
            onto.append(element);
            continue;
          }
          const href = safeLink(node.getAttribute('href') || '');
          if (href) {
            element.href = href;
            element.target = '_blank';
            element.rel = 'noopener noreferrer';
          }
        }
        if (node.tagName === 'IMG') {
          const refId = node.getAttribute('data-image-id');
          const src = node.getAttribute('src') || '';
          if (!keepAttachments || (!refId && !imageData(src))) continue;
          element.alt = node.alt;
          const width = node.getAttribute('width');
          if (width && /^[1-9]\d{0,4}$/.test(width)) element.setAttribute('width', width);
          if (refId) element.dataset.imageId = refId;
          else element.src = src;
        }
        if (node.tagName !== 'IMG') {
          if (/^(normal|bold|[1-9]00)$/.test(node.style.fontWeight)) element.style.fontWeight = node.style.fontWeight;
          if (node.style.backgroundColor && node.style.backgroundColor !== 'transparent') {
            element.style.backgroundColor = node.style.backgroundColor;
            element.style.color = '#231d12';
          }
          element.style.color = node.style.color || node.getAttribute('color') || element.style.color;
          element.style.fontFamily = node.style.fontFamily || node.getAttribute('face') || '';
          const size = node.style.fontSize;
          const keywordSize = fontSizeKeywords.indexOf(size);
          element.style.fontSize = fontSizes[keywordSize] || size || fontSizes[Number(node.getAttribute('size'))] || '';
          element.style.fontStyle = node.style.fontStyle;
          element.style.textDecorationLine = node.style.textDecorationLine;
          element.style.textAlign = node.style.textAlign || node.getAttribute('align') || '';
          if (/^(1|1\.5|2|2\.5)$/.test(node.style.lineHeight)) element.style.lineHeight = node.style.lineHeight;
          if (/^\d{1,3}px$/.test(node.style.marginInlineStart)) element.style.marginInlineStart = node.style.marginInlineStart;
          if (/^\d{1,3}px$/.test(node.style.marginLeft)) element.style.marginLeft = node.style.marginLeft;
        }
        copy(node.childNodes, element);
        onto.append(element);
      }
    }
    copy(source.childNodes, result);
    return result;
  }

  function appendReference(parent, ref) {
    const section = document.createElement('blockquote');
    const label = document.createElement(ref.type === 'bookmark' && safeLink(ref.url) ? 'a' : 'strong');
    label.textContent = ref.title;
    if (label.tagName === 'A') label.setAttribute('href', ref.url);
    section.append(label);
    if (ref.type === 'image') {
      const image = document.createElement('img');
      image.dataset.imageId = ref.imageId;
      image.alt = ref.title || '参考图';
      section.append(image);
    }
    if (ref.caption) {
      const caption = document.createElement('p');
      caption.textContent = ref.caption;
      section.append(caption);
    }
    parent.append(section);
  }

  function normalize(value) {
    const shelfGroups = [];
    const shelfGroupIds = new Set();
    for (const shelfGroup of Array.isArray(value?.shelfGroups) ? value.shelfGroups : []) {
      const name = text(shelfGroup?.name).trim().slice(0, 60);
      if (!name || !text(shelfGroup.id) || shelfGroupIds.has(shelfGroup.id)) continue;
      shelfGroupIds.add(shelfGroup.id);
      shelfGroups.push({ id: shelfGroup.id, name });
    }
    if (!shelfGroups.length) {
      shelfGroups.push({ id: 'personal', name: '个人笔记本组' }, { id: 'study', name: '学习笔记本组' });
      for (const group of shelfGroups) shelfGroupIds.add(group.id);
    }
    const defaultShelfGroupId = shelfGroups[0].id;
    const groupIds = new Set();
    const groups = [];
    for (const group of Array.isArray(value?.groups) ? value.groups : []) {
      if (!text(group?.id) || groupIds.has(group.id) || !text(group.name).trim()) continue;
      groupIds.add(group.id);
      groups.push({
        id: group.id,
        name: group.name.trim().slice(0, 60),
        shelfGroupId: shelfGroupIds.has(group.shelfGroupId) ? group.shelfGroupId : defaultShelfGroupId
      });
    }

    const notes = [];
    const noteIds = new Set();
    for (const note of Array.isArray(value?.notes) ? value.notes : []) {
      if (!text(note?.id) || noteIds.has(note.id)) continue;
      noteIds.add(note.id);
      const references = (Array.isArray(note.references) ? note.references : [])
        .filter(ref => ref?.type === 'bookmark' || (ref?.type === 'image' && text(ref.imageId)))
        .map(ref => ({
          type: ref.type,
          title: text(ref.title),
          caption: text(ref.caption),
          ...(ref.type === 'bookmark' ? { url: text(ref.url) } : { imageId: ref.imageId })
        }));
      const documentBody = cleanDocument(text(note.html));
      if (typeof note.html !== 'string') {
        if (text(note.body)) {
          const paragraph = document.createElement('p');
          paragraph.textContent = note.body;
          documentBody.append(paragraph);
        }
        references.forEach(ref => appendReference(documentBody, ref));
      }
      const updatedAt = Number.isFinite(note.updatedAt) ? note.updatedAt : 0;
      notes.push({
        id: note.id,
        groupId: groupIds.has(note.groupId) ? note.groupId : legacyInbox,
        title: text(note.title),
        html: documentBody.innerHTML,
        tags: Array.isArray(note.tags) ? tagsOf(note.tags.map(text).join(',')) : [],
        pinned: Boolean(note.pinned),
        // Older notes recorded only the last update; keep that as a stable fallback.
        createdAt: Number.isFinite(note.createdAt) ? note.createdAt : updatedAt,
        updatedAt
      });
    }
    if (!groupIds.has(legacyInbox) && notes.some(note => note.groupId === legacyInbox)) {
      let name = '未分类笔记';
      let suffix = 2;
      while (groups.some(group => group.name === name)) name = `未分类笔记 ${suffix++}`;
      groups.unshift({ id: legacyInbox, name, shelfGroupId: defaultShelfGroupId });
    }
    const sort = Object.hasOwn(noteSorts, value?.sort) ? value.sort : defaultSort;
    return { shelfGroups, groups, notes, sort };
  }

  function init({ getState, saveState }) {
    const el = name => document.getElementById(`notebook${name}`);
    const dialog = el('Dialog');
    const capture = el('Capture');
    const coverDialog = el('CoverDialog');
    const coverName = el('CoverName');
    const shelfGroupDialog = el('ShelfGroupDialog');
    const shelfGroupName = el('ShelfGroupName');
    const search = el('Search');
    const sort = el('Sort');
    const title = el('Title');
    const body = el('Body');
    const move = el('Move');
    const pin = el('Pin');
    const status = el('SaveStatus');
    const destination = el('Destination');
    const captureBook = el('CaptureBook');
    const tagInput = el('Tags');
    const sourceSelect = el('Source');
    const imageFile = el('ImageFile');
    const imageResize = el('ImageResize');
    const pdfFile = el('PdfFile');
    const pdfPreview = el('PdfPreview');
    const pdfFrame = el('PdfFrame');
    const pdfDownload = el('PdfDownload');
    const shelf = el('Summary');
    let groupFilter = '';
    let coverShelfGroupId = '';
    let editedShelfGroup = null;
    let tagFilter = '';
    let selectedId = null;
    let pendingReference = null;
    let insertSources = [];
    let editorRange = null;
    let imageTarget = null;
    let selectedImage = null;
    let imageDrag = null;
    let pdfTarget = null;
    let copiedFormat = null;
    let draggedBook = null;
    let shelfDropTarget = null;
    let saveTimer;
    let saveRequest = 0;
    const searchText = new WeakMap();

    const data = () => getState().notebook;
    const selectedNote = () => data().notes.find(note => note.id === selectedId);

    function sortedNotes(order = defaultSort) {
      const compare = noteSorts[order];
      return [...data().notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || compare(a, b));
    }

    function noteButton(note, open, snippet, showDate = false) {
      const button = document.createElement('button');
      button.className = 'btn notebook-note-button';
      const label = document.createElement('span');
      label.className = 'notebook-note-label';
      label.innerHTML = '<svg class="notebook-icon" aria-hidden="true"><use href="#nb-icon-note"/></svg>';
      label.append(`${note.pinned ? '• ' : ''}${titleOf(note)}`);
      button.append(label);
      if (snippet) {
        const detail = document.createElement('small');
        detail.textContent = snippet;
        button.append(detail);
      }
      if (showDate && note.updatedAt) {
        const date = document.createElement('small');
        date.textContent = new Date(note.updatedAt).toLocaleDateString('zh-CN');
        button.append(date);
      }
      button.onclick = open;
      return button;
    }

    function setShelfDropTarget(target, placement = 'group') {
      if (shelfDropTarget === target && target?.dataset.dropPlacement === placement) return;
      shelfDropTarget?.classList.remove('notebook-shelf-drop-target');
      shelfDropTarget?.removeAttribute('data-drop-placement');
      shelfDropTarget = target;
      if (!target) return;
      target.classList.add('notebook-shelf-drop-target');
      target.dataset.dropPlacement = placement;
    }

    function moveBookToShelfGroup(book, groupId, neighbor = null, placement = 'before') {
      if (neighbor) {
        const { groups } = data();
        groups.splice(groups.indexOf(book), 1);
        const index = groups.indexOf(neighbor) + (placement === 'after' ? 1 : 0);
        groups.splice(index, 0, book);
      }
      book.shelfGroupId = groupId;
      save();
      renderSummary(book);
    }

    function renderSummary(focusBook = null) {
      draggedBook = null;
      setShelfDropTarget(null);
      const { groups, notes, shelfGroups } = data();
      const counts = new Map();
      for (const note of notes) counts.set(note.groupId, (counts.get(note.groupId) || 0) + 1);
      let focusCover;
      const covers = new Map(shelfGroups.map(group => [group.id, []]));
      groups.forEach((book, index) => {
        const item = document.createElement('div');
        item.className = 'notebook-shelf-item';
        const cover = document.createElement('button');
        cover.className = `notebook-cover notebook-cover-${index % 6}`;
        cover.setAttribute('aria-label', `打开笔记本：${book.name}`);
        cover.onclick = () => openNotebook(book.id);
        cover.draggable = groups.length > 1 || shelfGroups.length > 1;
        if (cover.draggable) cover.title = '点击打开，拖动可调整顺序或换组';
        item.ondragstart = event => {
          event.stopPropagation();
          draggedBook = book;
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('application/x-momo-notebook', book.id);
          item.classList.add('notebook-shelf-item-dragging');
        };
        item.ondragend = event => {
          event.stopPropagation();
          draggedBook = null;
          setShelfDropTarget(null);
          item.classList.remove('notebook-shelf-item-dragging');
        };
        const dropPlacement = event => {
          const { left, width } = item.getBoundingClientRect();
          return event.clientX < left + width / 2 ? 'before' : 'after';
        };
        item.ondragover = event => {
          if (!draggedBook || draggedBook === book) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = 'move';
          setShelfDropTarget(item, dropPlacement(event));
        };
        item.ondragleave = event => {
          if (item === shelfDropTarget && !item.contains(event.relatedTarget)) setShelfDropTarget(null);
        };
        item.ondrop = event => {
          if (!draggedBook || draggedBook === book) return;
          event.preventDefault();
          event.stopPropagation();
          moveBookToShelfGroup(draggedBook, book.shelfGroupId, book, dropPlacement(event));
        };
        const label = document.createElement('button');
        label.className = 'notebook-cover-label';
        label.draggable = cover.draggable;
        label.textContent = book.name;
        label.title = '双击修改名称';
        label.setAttribute('aria-label', `修改笔记本名称：${book.name}`);
        label.ondblclick = () => renameCover(book, label);
        label.onclick = event => { if (event.detail === 0) renameCover(book, label); };
        const name = document.createElement('span');
        name.className = 'notebook-shelf-name';
        name.textContent = `${book.name} · ${counts.get(book.id) || 0} 篇`;
        const moveBook = document.createElement('select');
        moveBook.className = 'notebook-shelf-move';
        moveBook.setAttribute('aria-label', `移动笔记本分组：${book.name}`);
        moveBook.add(new Option('移到分组…', ''));
        moveBook.options[0].disabled = true;
        for (const group of shelfGroups) {
          if (group.id !== book.shelfGroupId) moveBook.add(new Option(group.name, group.id));
        }
        moveBook.value = '';
        moveBook.disabled = shelfGroups.length < 2;
        moveBook.onchange = () => moveBookToShelfGroup(book, moveBook.value);
        item.append(cover, label, name, moveBook);
        covers.get(book.shelfGroupId).push(item);
        if (book === focusBook) focusCover = cover;
      });
      const sections = shelfGroups.map((group, index) => {
        const section = document.createElement('section');
        section.className = 'notebook-shelf-group';
        section.ondragover = event => {
          if (!draggedBook || draggedBook.shelfGroupId === group.id) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setShelfDropTarget(section);
        };
        section.ondragleave = event => {
          if (section === shelfDropTarget && !section.contains(event.relatedTarget)) setShelfDropTarget(null);
        };
        section.ondrop = event => {
          if (!draggedBook || draggedBook.shelfGroupId === group.id) return;
          event.preventDefault();
          event.stopPropagation();
          moveBookToShelfGroup(draggedBook, group.id);
        };
        const header = document.createElement('div');
        header.className = 'notebook-shelf-group-header';
        const heading = document.createElement('h3');
        heading.id = `notebookShelfGroupTitle-${index}`;
        heading.textContent = group.name;
        section.setAttribute('aria-labelledby', heading.id);
        const rename = document.createElement('button');
        rename.className = 'btn';
        rename.textContent = '重命名分组';
        rename.onclick = () => openShelfGroupForm(group);
        header.append(heading, rename);
        const row = document.createElement('div');
        row.className = 'notebook-shelf-covers';
        const add = document.createElement('button');
        add.className = 'notebook-cover-add';
        const plus = document.createElement('span');
        plus.textContent = '＋';
        plus.setAttribute('aria-hidden', 'true');
        add.append(plus, '新建笔记本');
        add.setAttribute('aria-label', `在${group.name}中新建笔记本`);
        add.onclick = () => openCoverForm(group.id);
        row.append(...covers.get(group.id), add);
        section.append(header, row);
        return section;
      });
      shelf.replaceChildren(...sections);
      focusCover?.focus();
    }

    function openCoverForm(shelfGroupId) {
      coverShelfGroupId = shelfGroupId;
      coverName.value = '';
      coverName.setCustomValidity('');
      coverDialog.showModal();
      coverName.focus();
    }

    function openShelfGroupForm(group = null) {
      editedShelfGroup = group;
      el('ShelfGroupHeading').textContent = group ? '重命名笔记本分组' : '新建笔记本分组';
      shelfGroupName.value = group?.name ?? '';
      shelfGroupName.setCustomValidity('');
      shelfGroupDialog.showModal();
      shelfGroupName.select();
    }

    function renameCover(book, label) {
      const input = document.createElement('input');
      input.className = 'notebook-cover-label notebook-cover-input';
      input.setAttribute('aria-label', '笔记本名称');
      input.maxLength = 60;
      input.value = book.name;
      label.replaceWith(input);
      input.focus();
      input.select();
      function finish(keep, refocus = false) {
        if (!input.isConnected) return;
        const name = input.value.trim();
        input.replaceWith(label);
        if (keep && !notebookNameError(name, book.id) && name !== book.name) {
          book.name = name;
          save();
          label.textContent = name;
          label.setAttribute('aria-label', `修改笔记本名称：${name}`);
          const item = label.parentElement;
          item.querySelector('.notebook-cover').setAttribute('aria-label', `打开笔记本：${name}`);
          item.querySelector('.notebook-shelf-move').setAttribute('aria-label', `移动笔记本分组：${name}`);
          const count = data().notes.filter(note => note.groupId === book.id).length;
          item.querySelector('.notebook-shelf-name').textContent = `${name} · ${count} 篇`;
        }
        if (refocus) label.focus();
      }
      input.onblur = () => finish(true);
      input.oninput = () => input.setCustomValidity('');
      input.onkeydown = event => {
        if (event.isComposing) return;
        if (event.key === 'Escape') finish(false, true);
        if (event.key !== 'Enter') return;
        event.preventDefault();
        const error = notebookNameError(input.value.trim(), book.id);
        if (error) {
          input.setCustomValidity(error);
          input.reportValidity();
        } else finish(true, true);
      };
    }

    function notebookNameError(name, currentId) {
      if (!name) return '请输入笔记本名称。';
      if (data().groups.some(group => group.id !== currentId && group.name === name)) {
        return '已有同名笔记本，请换一个名称。';
      }
      return '';
    }

    function navigationButton(label, active, action) {
      const button = document.createElement('button');
      button.className = 'btn notebook-note-button';
      button.textContent = label;
      button.setAttribute('aria-pressed', String(active));
      button.onclick = action;
      return button;
    }

    function bookOptions() {
      const { groups, shelfGroups } = data();
      const sections = new Map(shelfGroups.map(group => {
        const section = document.createElement('optgroup');
        section.label = group.name;
        return [group.id, section];
      }));
      for (const book of groups) sections.get(book.shelfGroupId).append(new Option(book.name, book.id));
      return [...sections.values()].filter(section => section.children.length);
    }

    function renderTags() {
      const tags = [...new Set(data().notes.filter(note => note.groupId === groupFilter).flatMap(note => note.tags))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
      if (!tags.includes(tagFilter)) tagFilter = '';
      el('TagFilter').replaceChildren(...(tags.length ? tags.map(tag => navigationButton(`#${tag}`, tag === tagFilter, () => {
        tagFilter = tagFilter === tag ? '' : tag;
        renderTags();
        selectNote(matchingNotes()[0]?.note);
      })) : ['还没有标签']));
    }

    function matchingNotes() {
      const query = search.value.trim().toLowerCase();
      const results = [];
      for (const note of sortedNotes(data().sort)) {
        if (note.groupId !== groupFilter || (tagFilter && !note.tags.includes(tagFilter))) continue;
        if (!searchText.has(note)) {
          const content = cleanDocument(note.html);
          const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
          let summary = '';
          let previousBlock;
          while (walker.nextNode()) {
            const node = walker.currentNode;
            const block = node.parentElement.closest('p,div,li,blockquote,h1,h2,h3,h4,td,th');
            if (summary && (block !== previousBlock || node.previousSibling?.nodeName === 'BR')) summary += ' ';
            summary += node.data;
            previousBlock = block;
          }
          searchText.set(note, [summary.replace(/\s+/g, ' ').trim(), ...Array.from(content.querySelectorAll('a[href], img'), item => item.getAttribute('href') || item.alt)]);
        }
        const fields = searchText.get(note);
        let snippet = fields[0].slice(0, 85) || fields[1] || '空白笔记';
        if (query) {
          const match = [titleOf(note), ...fields, ...note.tags.map(tag => `#${tag}`)].find(field => field.toLowerCase().includes(query));
          if (!match) continue;
          const index = match.toLowerCase().indexOf(query);
          const start = Math.max(0, index - 22);
          const end = index + query.length + 32;
          snippet = `${start ? '…' : ''}${match.slice(start, end).replace(/\s+/g, ' ')}${end < match.length ? '…' : ''}`;
        }
        results.push({ note, snippet });
      }
      return results;
    }

    function renderList() {
      sort.value = data().sort;
      const buttons = matchingNotes().map(({ note, snippet }) => {
        const button = noteButton(note, () => selectNote(note), snippet, true);
        button.setAttribute('aria-current', note.id === selectedId ? 'true' : 'false');
        return button;
      });
      el('List').replaceChildren(...(buttons.length ? buttons : [search.value.trim() || tagFilter ? '没有找到匹配的笔记。' : '这个笔记本还没有笔记。']));
    }

    async function save() {
      clearTimeout(saveTimer);
      saveTimer = undefined;
      const request = ++saveRequest;
      status.textContent = '正在保存…';
      const saved = await saveState();
      if (request === saveRequest) status.textContent = saved ? '已保存到此浏览器' : '未保存，请导出备份';
    }

    function flush() {
      if (saveTimer !== undefined) save();
    }

    function update(note, delayed = false) {
      note.updatedAt = Date.now();
      if (delayed) {
        saveRequest++;
        status.textContent = '正在保存…';
        clearTimeout(saveTimer);
        saveTimer = setTimeout(save, 250);
      } else {
        save();
      }
      renderList();
      renderSummary();
    }

    function hydrateImages() {
      for (const image of body.querySelectorAll('img[data-image-id]:not([src])')) {
        const source = getState().refImages.find(item => item.id === image.dataset.imageId)?.src;
        if (source && (safeLink(source) || imageData(source))) image.src = source;
        else image.title = '原图已从画板移除';
      }
    }

    function positionImageResize() {
      if (!selectedImage || !body.contains(selectedImage)) {
        imageResize.hidden = true;
        return;
      }
      const box = selectedImage.getBoundingClientRect();
      const editor = body.closest('.notebook-editor').getBoundingClientRect();
      imageResize.hidden = !box.width || box.bottom > editor.bottom || box.bottom <= editor.top || box.right > editor.right + 1;
      imageResize.style.left = `${box.right - 20}px`;
      imageResize.style.top = `${box.bottom - 20}px`;
    }

    const imageResizeObserver = new ResizeObserver(positionImageResize);

    function selectImage(image) {
      if (imageDrag) finishImageResize(false);
      selectedImage?.classList.remove('notebook-image-selected');
      imageResizeObserver.disconnect();
      selectedImage = image;
      if (image) {
        image.classList.add('notebook-image-selected');
        imageResizeObserver.observe(image);
      }
      positionImageResize();
    }

    function changeImageWidth(width) {
      const container = selectedImage.parentElement.clientWidth || body.clientWidth;
      const maxWidth = Math.max(1, Math.min(container, 99999));
      selectedImage.width = Math.min(maxWidth, Math.max(32, Math.round(width)));
      positionImageResize();
    }

    function finishImageResize(commit) {
      const drag = imageDrag;
      imageDrag = null;
      if (imageResize.hasPointerCapture(drag.id)) imageResize.releasePointerCapture(drag.id);
      if (commit) saveDocument();
      else if (drag.original === null) drag.image.removeAttribute('width');
      else drag.image.setAttribute('width', drag.original);
      positionImageResize();
    }

    imageResize.onpointerdown = event => {
      if (!selectedImage || imageDrag || event.button !== 0) return;
      event.preventDefault();
      imageResize.setPointerCapture(event.pointerId);
      const box = selectedImage.getBoundingClientRect();
      imageDrag = { id: event.pointerId, image: selectedImage, original: selectedImage.getAttribute('width'), x: event.clientX, y: event.clientY, width: box.width, ratio: box.width / box.height };
    };
    imageResize.onpointermove = event => {
      if (imageDrag?.id !== event.pointerId) return;
      const dx = event.clientX - imageDrag.x;
      const dy = (event.clientY - imageDrag.y) * imageDrag.ratio;
      changeImageWidth(imageDrag.width + (Math.abs(dx) >= Math.abs(dy) ? dx : dy));
    };
    imageResize.onpointerup = event => {
      if (imageDrag?.id === event.pointerId) finishImageResize(true);
    };
    imageResize.onlostpointercapture = imageResize.onpointercancel = event => {
      if (imageDrag?.id === event.pointerId) finishImageResize(false);
    };
    imageResize.onkeydown = event => {
      const directions = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
      if (!selectedImage || !Object.hasOwn(directions, event.key)) return;
      event.preventDefault();
      changeImageWidth(selectedImage.getBoundingClientRect().width + 16 * directions[event.key]);
      saveDocument();
    };
    imageResize.ondblclick = () => {
      if (!selectedImage) return;
      selectedImage.removeAttribute('width');
      positionImageResize();
      saveDocument();
    };
    window.addEventListener('resize', positionImageResize);
    dialog.addEventListener('scroll', positionImageResize, true);

    function captureRange() {
      const selection = window.getSelection();
      if (selection.rangeCount && body.contains(selection.getRangeAt(0).commonAncestorContainer)) {
        editorRange = selection.getRangeAt(0).cloneRange();
      }
    }

    function focusEditor(range = editorRange) {
      body.focus();
      const selection = window.getSelection();
      if (!range || !body.contains(range.commonAncestorContainer)) {
        range = document.createRange();
        range.selectNodeContents(body);
        range.collapse(false);
      }
      selection.removeAllRanges();
      selection.addRange(range);
    }

    function saveDocument() {
      const note = selectedNote();
      if (!note) return;
      const html = cleanDocument(body).innerHTML;
      if (html === note.html) return;
      note.html = html;
      searchText.delete(note);
      update(note, true);
    }

    function insertDocument(html, range = editorRange) {
      focusEditor(range);
      document.execCommand('insertHTML', false, html);
      hydrateImages();
      captureRange();
      saveDocument();
    }

    function applyFormat(command, value = null) {
      focusEditor();
      document.execCommand('styleWithCSS', false, true);
      document.execCommand(command, false, value);
      captureRange();
      saveDocument();
    }

    function initPalette(name, command, colors, initialColor) {
      const trigger = el(`${name}Color`);
      const palette = el(`${name}Palette`);
      const swatches = el(`${name}Swatches`);
      let activeColor = initialColor;

      function choose(color) {
        activeColor = color;
        trigger.style.setProperty('--current-color', color);
        for (const swatch of swatches.children) {
          swatch.setAttribute('aria-pressed', String(swatch.dataset.color === activeColor));
        }
        palette.hidePopover();
        applyFormat(command, color);
      }

      for (const color of colors) {
        const swatch = document.createElement('button');
        swatch.type = 'button';
        swatch.className = 'notebook-swatch';
        swatch.dataset.color = color;
        swatch.style.setProperty('--swatch', color);
        swatch.title = color === 'transparent' ? '取消高亮' : color.toUpperCase();
        swatch.setAttribute('aria-label', swatch.title);
        swatch.setAttribute('aria-pressed', String(color === activeColor));
        if (color === 'transparent') swatch.classList.add('notebook-swatch-clear');
        swatch.onclick = () => choose(color);
        swatches.append(swatch);
      }

      trigger.onclick = () => {
        if (palette.matches(':popover-open')) {
          palette.hidePopover();
          return;
        }
        captureRange();
        palette.showPopover();
        const anchor = trigger.getBoundingClientRect();
        const { offsetWidth, offsetHeight } = palette;
        const left = Math.max(8, Math.min(anchor.left, document.documentElement.clientWidth - offsetWidth - 8));
        const top = anchor.bottom + offsetHeight + 12 <= window.innerHeight ? anchor.bottom + 4 : anchor.top - offsetHeight - 4;
        palette.style.left = `${left}px`;
        palette.style.top = `${Math.max(8, top)}px`;
        (swatches.querySelector('[aria-pressed="true"]') || swatches.firstElementChild).focus({ preventScroll: true });
      };
      palette.addEventListener('toggle', () => {
        trigger.setAttribute('aria-expanded', String(palette.matches(':popover-open')));
      });
      palette.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        palette.hidePopover();
        trigger.focus({ preventScroll: true });
      });
      return choose;
    }

    function setLineHeight(value) {
      focusEditor();
      const selection = window.getSelection();
      let range = selection.getRangeAt(0);
      let blocks = [...body.querySelectorAll(paragraphBlocks)].filter(block => range.intersectsNode(block));
      if (!blocks.length) {
        document.execCommand('formatBlock', false, 'p');
        range = selection.getRangeAt(0);
        blocks = [...body.querySelectorAll('p')].filter(block => range.intersectsNode(block));
      }
      for (const block of blocks) block.style.lineHeight = value;
      captureRange();
      saveDocument();
    }

    function insertImageFile(file, note, range) {
      if (!file) return;
      if (!/^image\/(png|jpeg|webp|gif|avif)$/i.test(file.type)) {
        status.textContent = '请选择 PNG、JPEG、WebP、GIF 或 AVIF 图片';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (!dialog.open || selectedNote() !== note || !imageData(reader.result)) return;
        const image = document.createElement('img');
        image.src = reader.result;
        image.alt = file.name || '截图';
        insertDocument(image.outerHTML, range);
      };
      reader.onerror = () => { status.textContent = '图片读取失败'; };
      reader.readAsDataURL(file);
    }

    async function readPdfAttachment(file) {
      if (await file.slice(0, 5).text() !== '%PDF-') throw new Error('不是有效的 PDF 文件');
      const encoded = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const attachment = document.createElement('a');
      attachment.dataset.notebookPdf = encoded;
      attachment.href = '#';
      attachment.contentEditable = 'false';
      attachment.textContent = file.name || '附件.pdf';
      return attachment;
    }

    async function insertPdfFiles(files, note, range) {
      if (!files.length || !note) return;
      const pdfs = files.filter(file => file.type === 'application/pdf' || /\.pdf$/i.test(file.name));
      if (!pdfs.length) {
        status.textContent = '请选择 PDF 文件';
        return;
      }
      const results = await Promise.allSettled(pdfs.map(readPdfAttachment));
      if (!dialog.open || selectedNote() !== note) return;
      const attachments = results.filter(result => result.status === 'fulfilled').map(result => result.value);
      if (attachments.length) insertDocument(attachments.map(link => `<p>${link.outerHTML}</p>`).join(''), range);
      if (attachments.length !== files.length) status.textContent = attachments.length ? '部分文件未能作为 PDF 插入' : '无法读取 PDF，请检查文件';
    }

    function pdfDropRange(event) {
      const position = document.caretPositionFromPoint?.(event.clientX, event.clientY);
      const range = position ? document.createRange() : document.caretRangeFromPoint?.(event.clientX, event.clientY);
      if (position) range.setStart(position.offsetNode, position.offset);
      if (!range || !body.contains(range.startContainer)) return null;
      const element = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement;
      const link = element.closest('a');
      if (link && body.contains(link)) range.setStartAfter(link);
      range.collapse(true);
      return range;
    }

    function previewPdf(attachment) {
      const encoded = attachment.dataset.notebookPdf;
      if (!pdfData(encoded)) return;
      const decoded = atob(encoded);
      const bytes = new Uint8Array(decoded.length);
      for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      el('PdfTitle').textContent = attachment.textContent;
      pdfDownload.href = url;
      pdfDownload.download = attachment.textContent;
      const canPreview = navigator.pdfViewerEnabled !== false;
      el('PdfUnavailable').hidden = canPreview;
      pdfFrame.hidden = !canPreview;
      pdfPreview.showModal();
      if (canPreview) pdfFrame.src = url;
    }

    pdfPreview.addEventListener('close', () => {
      if (pdfPreview.open) return;
      URL.revokeObjectURL(pdfDownload.href);
      pdfDownload.removeAttribute('href');
      pdfFrame.removeAttribute('src');
    });

    function selectNote(note) {
      selectImage(null);
      flush();
      selectedId = note?.id ?? null;
      editorRange = null;
      el('Fields').hidden = !note;
      el('Empty').hidden = Boolean(note);
      renderList();
      if (!note) return;
      title.value = note.title;
      body.replaceChildren(...cleanDocument(note.html).childNodes);
      hydrateImages();
      tagInput.value = note.tags.join('，');
      move.value = note.groupId;
      pin.textContent = note.pinned ? '取消置顶' : '置顶';
      pin.setAttribute('aria-pressed', String(note.pinned));
    }

    function openNotebook(groupId, note) {
      const book = data().groups.find(group => group.id === groupId);
      if (!book) return;
      search.value = '';
      groupFilter = groupId;
      tagFilter = '';
      el('Heading').textContent = book.name;
      move.replaceChildren(...bookOptions());
      renderTags();
      if (!dialog.open) dialog.showModal();
      selectNote(note || matchingNotes()[0]?.note);
    }

    function createNote(groupId, title = '') {
      const now = Date.now();
      const note = { id: newId(), groupId, title, html: '', tags: [], pinned: false, createdAt: now, updatedAt: now };
      data().notes.push(note);
      return note;
    }

    function newNote(groupId) {
      const note = createNote(groupId);
      openNotebook(note.groupId, note);
      update(note);
      title.focus();
    }

    const bookmarkReference = bookmark => ({ type: 'bookmark', title: text(bookmark.title) || '书签', url: text(bookmark.url) });
    const imageReference = image => ({ type: 'image', title: text(image.name) || '参考图', imageId: image.id });

    function openCapture(reference = null) {
      pendingReference = reference;
      el('CaptureHeading').textContent = reference ? '加入笔记' : '在正文中插入资料';
      el('CaptureSubmit').textContent = reference ? '加入笔记' : '插入正文';
      el('CaptureSource').textContent = reference?.title || '';
      el('Caption').value = '';
      el('DestinationField').hidden = !reference;
      el('SourceField').hidden = Boolean(reference);
      if (!reference) {
        insertSources = [...getState().bookmarks.map(bookmarkReference), ...getState().refImages.map(imageReference)];
        sourceSelect.replaceChildren(...insertSources.map((item, index) => new Option(
          `${item.type === 'bookmark' ? '书签' : '画板图'} · ${item.title}`, String(index)
        )));
        if (!insertSources.length) sourceSelect.add(new Option('还没有书签或画板图片', ''));
      }
      el('CaptureSubmit').disabled = reference ? !data().groups.length : !insertSources.length;
      if (reference) {
        captureBook.replaceChildren(...bookOptions());
        if (!data().groups.length) captureBook.add(new Option('请先在书架新建笔记本', ''));
        captureBook.disabled = !data().groups.length;
        renderCaptureNotes();
      }
      capture.showModal();
    }

    function renderCaptureNotes() {
      destination.replaceChildren(new Option('＋ 新建笔记', ''), ...sortedNotes()
        .filter(note => note.groupId === captureBook.value)
        .map(note => new Option(titleOf(note), note.id)));
      destination.disabled = !captureBook.value;
    }

    captureBook.onchange = renderCaptureNotes;
    el('AddShelfGroup').onclick = () => openShelfGroupForm();
    el('CancelShelfGroup').onclick = () => shelfGroupDialog.close();
    shelfGroupName.oninput = () => shelfGroupName.setCustomValidity('');
    el('ShelfGroupForm').onsubmit = event => {
      event.preventDefault();
      const name = shelfGroupName.value.trim();
      const duplicate = data().shelfGroups.some(group => group !== editedShelfGroup && group.name === name);
      if (!name || duplicate) {
        shelfGroupName.setCustomValidity(name ? '已有同名分组，请换一个名称。' : '请输入分组名称。');
        shelfGroupName.reportValidity();
        return;
      }
      if (editedShelfGroup) editedShelfGroup.name = name;
      else data().shelfGroups.push({ id: newId(), name });
      save();
      shelfGroupDialog.close();
      renderSummary();
      el('AddShelfGroup').focus();
    };
    coverName.oninput = () => coverName.setCustomValidity('');
    el('CancelCover').onclick = () => coverDialog.close();
    el('CoverForm').onsubmit = event => {
      event.preventDefault();
      const name = coverName.value.trim();
      const error = notebookNameError(name);
      if (error) {
        coverName.setCustomValidity(error);
        coverName.reportValidity();
        return;
      }
      const book = { id: newId(), name, shelfGroupId: coverShelfGroupId };
      data().groups.push(book);
      save();
      coverDialog.close();
      renderSummary(book);
    };
    el('New').onclick = () => newNote(groupFilter);
    search.oninput = renderList;
    sort.onchange = () => {
      data().sort = sort.value;
      renderList();
      save();
    };
    title.oninput = () => {
      const note = selectedNote();
      note.title = title.value;
      update(note, true);
    };
    body.oninput = () => {
      if (selectedImage && !body.contains(selectedImage)) selectImage(null);
      saveDocument();
    };
    body.onblur = captureRange;
    document.addEventListener('selectionchange', captureRange);
    body.onpaste = event => {
      event.preventDefault();
      captureRange();
      const clipboard = event.clipboardData;
      if (!clipboard) return;
      const image = Array.from(clipboard.files).find(file => file.type.startsWith('image/'));
      if (image) {
        insertImageFile(image, selectedNote(), editorRange);
        return;
      }
      const html = clipboard.getData('text/html');
      if (html) insertDocument(cleanDocument(html, false).innerHTML);
      else document.execCommand('insertText', false, clipboard.getData('text/plain'));
      saveDocument();
    };
    body.ondragover = event => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    };
    body.ondrop = event => {
      event.preventDefault();
      const files = Array.from(event.dataTransfer?.files || []);
      insertPdfFiles(files, selectedNote(), pdfDropRange(event));
    };
    body.onclick = event => {
      selectImage(event.target.closest('img[src]'));
      const task = event.target.closest('button[data-notebook-task]');
      if (task) {
        const checked = task.dataset.notebookTask !== 'true';
        task.dataset.notebookTask = String(checked);
        task.setAttribute('aria-checked', String(checked));
        task.textContent = checked ? '☑' : '☐';
        saveDocument();
        return;
      }
      const link = event.target.closest('a[href]');
      if (link?.hasAttribute('data-notebook-pdf')) {
        event.preventDefault();
        previewPdf(link);
        return;
      }
      if (link && (event.ctrlKey || event.metaKey)) window.open(link.href, '_blank', 'noopener,noreferrer');
    };
    el('Toolbar').onmousedown = event => {
      if (event.target.closest('button')) event.preventDefault();
    };
    el('Toolbar').onclick = event => {
      const button = event.target.closest('button[data-format]');
      if (!button) return;
      applyFormat(button.dataset.format, button.dataset.value ?? null);
    };
    el('Toolbar').onchange = event => {
      const control = event.target;
      const value = control.value;
      if (!value) return;
      if (control.dataset.format) applyFormat(control.dataset.format, value);
      else if (control === el('Align') || control === el('Indent')) applyFormat(value);
      else if (control === el('LineHeight')) setLineHeight(value);
      if (control.tagName === 'SELECT') control.selectedIndex = 0;
    };
    const chooseTextColor = initPalette('Text', 'foreColor', [
      '#35c78e', '#32bf60', '#32c547', '#289771', '#2cab43', '#8bc477', '#96bd49', '#b6e689', '#c8d5a2', '#e9f3c3',
      '#36b09e', '#419f95', '#367f75', '#205d6e', '#195779', '#17634c', '#73b893', '#9adbb1', '#c6eee7', '#ffeb8d',
      '#6b91c5', '#405a9c', '#5d4086', '#8380c2', '#a79dbb', '#c2b8da', '#d4e3f7', '#f3e5e2', '#eeeef4', '#fafafb',
      '#dfa24e', '#a33c2c', '#871d50', '#625035', '#39393e', '#62636b', '#91919c', '#afaebb', '#d3d2dc', '#ffffff'
    ], '#d93025');
    initPalette('Highlight', 'hiliteColor', [
      '#fff29b', '#e9edac', '#dbf2c8', '#c8efd7', '#c1f3ed', '#d4e7ff',
      '#dbd8f3', '#fad7e8', '#fcdacd', '#fbdcba', '#d8d8d8', 'transparent'
    ], '#fff29b');
    el('ThemeColors').onclick = () => el('TextSwatches').firstElementChild.focus();
    el('SystemColor').onchange = event => chooseTextColor(event.target.value);
    el('InsertTask').onclick = () => insertDocument(`${taskButton(false).outerHTML}&nbsp;`);
    el('InsertTable').onclick = () => {
      const row = `<tr>${'<td><br></td>'.repeat(3)}</tr>`;
      insertDocument(`<table><tbody>${row.repeat(3)}</tbody></table><p><br></p>`);
    };
    const painter = el('FormatPainter');
    painter.onclick = () => {
      focusEditor();
      if (window.getSelection().isCollapsed) {
        status.textContent = copiedFormat ? '请选中要应用格式的文字' : '请先选中要复制格式的文字';
        return;
      }
      const toggles = ['bold', 'italic', 'underline', 'strikeThrough'];
      const values = ['fontName', 'fontSize', 'foreColor'];
      if (!copiedFormat) {
        copiedFormat = {
          enabled: toggles.filter(command => document.queryCommandState(command)),
          values: [...values.map(command => [command, document.queryCommandValue(command)]),
            ['hiliteColor', document.queryCommandValue('backColor')]]
        };
        painter.setAttribute('aria-pressed', 'true');
        status.textContent = '已复制格式，请选中文字后再次点击格式刷';
        return;
      }
      document.execCommand('styleWithCSS', false, true);
      document.execCommand('removeFormat');
      for (const command of copiedFormat.enabled) document.execCommand(command);
      for (const [command, value] of copiedFormat.values) {
        if (value && value !== 'rgba(0, 0, 0, 0)') document.execCommand(command, false, value);
      }
      copiedFormat = null;
      painter.setAttribute('aria-pressed', 'false');
      captureRange();
      saveDocument();
    };
    el('Link').onclick = () => {
      const url = window.prompt('输入链接地址（https:// 或 http://）');
      if (url === null) return;
      const href = safeLink(url.trim());
      if (!href) {
        status.textContent = '请输入有效的 http:// 或 https:// 链接';
        return;
      }
      focusEditor();
      if (window.getSelection().isCollapsed) {
        const link = document.createElement('a');
        link.href = href;
        link.textContent = href;
        insertDocument(link.outerHTML);
      } else {
        document.execCommand('createLink', false, href);
        saveDocument();
      }
    };
    el('InsertSource').onclick = () => { captureRange(); openCapture(); };
    el('InsertImage').onclick = () => {
      captureRange();
      imageTarget = { note: selectedNote(), range: editorRange };
      imageFile.click();
    };
    imageFile.onchange = () => {
      if (imageTarget) insertImageFile(imageFile.files[0], imageTarget.note, imageTarget.range);
      imageFile.value = '';
    };
    el('InsertPdf').onclick = () => {
      captureRange();
      pdfTarget = { note: selectedNote(), range: editorRange };
      pdfFile.click();
    };
    pdfFile.onchange = () => {
      if (pdfTarget) insertPdfFiles(Array.from(pdfFile.files), pdfTarget.note, pdfTarget.range);
      pdfFile.value = '';
    };
    tagInput.oninput = () => {
      const note = selectedNote();
      note.tags = tagsOf(tagInput.value);
      renderTags();
      update(note, true);
    };
    tagInput.onblur = () => { if (selectedNote()) tagInput.value = selectedNote().tags.join('，'); };
    move.onchange = () => {
      const note = selectedNote();
      note.groupId = move.value;
      update(note);
      openNotebook(note.groupId, note);
    };
    pin.onclick = () => {
      const note = selectedNote();
      note.pinned = !note.pinned;
      pin.textContent = note.pinned ? '取消置顶' : '置顶';
      pin.setAttribute('aria-pressed', String(note.pinned));
      update(note);
    };
    el('Delete').onclick = () => {
      const note = selectedNote();
      if (!confirm(`确定删除「${titleOf(note)}」吗？`)) return;
      data().notes = data().notes.filter(item => item !== note);
      save();
      renderTags();
      selectNote(null);
      renderSummary();
    };
    el('CancelCapture').onclick = () => capture.close();
    el('CaptureForm').onsubmit = event => {
      event.preventDefault();
      const source = pendingReference || insertSources[Number(sourceSelect.value)];
      if (!source || (pendingReference && !data().groups.some(group => group.id === captureBook.value))) return;
      const fragment = document.createElement('div');
      appendReference(fragment, { ...source, caption: el('Caption').value.trim() });
      const html = cleanDocument(fragment).innerHTML;
      capture.close();
      if (!pendingReference) {
        insertDocument(`${html}<p><br></p>`);
        return;
      }
      const target = data().notes.find(item => item.id === destination.value && item.groupId === captureBook.value)
        || createNote(captureBook.value, source.title);
      target.html += html;
      searchText.delete(target);
      openNotebook(target.groupId, target);
      update(target);
    };
    dialog.addEventListener('close', () => {
      selectImage(null);
      flush();
    });
    window.addEventListener('pagehide', flush);

    renderSummary();
    return {
      renderSummary,
      reset() {
        saveRequest++;
        clearTimeout(saveTimer);
        saveTimer = undefined;
        selectedId = null;
        pendingReference = null;
        status.textContent = '';
      },
      addBookmark(bookmark) {
        openCapture(bookmarkReference(bookmark));
      },
      addImage(image) {
        openCapture(imageReference(image));
      }
    };
  }

  return { init, normalize };
})();
