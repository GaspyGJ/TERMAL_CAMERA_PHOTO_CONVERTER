const fileInput = document.getElementById('fileInput');
const dropZone = document.getElementById('dropZone');
const selectedCount = document.getElementById('selectedCount');
const startNumberInput = document.getElementById('startNumber');
const referenceInput = document.getElementById('referenceInput');
const referenceStatus = document.getElementById('referenceStatus');
const convertButton = document.getElementById('convertButton');
const downloadButton = document.getElementById('downloadButton');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');
const convertedCount = document.getElementById('convertedCount');
const errorList = document.getElementById('errorList');
const previewCanvas = document.getElementById('previewCanvas');
const previewMeta = document.getElementById('previewMeta');
const thumbnailList = document.getElementById('thumbnailList');
const activeControls = document.getElementById('activeControls');
const activeImageInfo = document.getElementById('activeImageInfo');
const rotateLeftButton = document.getElementById('rotateLeftButton');
const rotateRightButton = document.getElementById('rotateRightButton');

let selectedItems = [];
let activeIndex = -1;
let zipBlobUrl = null;
let currentJpegProfile = null;

function updateSelection(files) {
  const imageFiles = Array.from(files).filter(isImageFile);
  if (imageFiles.length === 0) return;

  cleanupItems();
  selectedItems = imageFiles.map((file, index) => ({
    id: `${file.name}-${file.lastModified}-${index}`,
    file,
    previewUrl: URL.createObjectURL(file),
    rotation: 0,
    resizeMode: 'fill'
  }));
  activeIndex = selectedItems.length ? 0 : -1;

  selectedCount.textContent = selectedItems.length;
  convertButton.disabled = selectedItems.length === 0;
  downloadButton.disabled = true;
  errorList.textContent = '';
  convertedCount.textContent = `${selectedItems.length} fotos listas para convertir`;
  renderThumbnailList();
  syncControlsFromActiveItem();
  renderPreview();
}

function isImageFile(file) {
  return file.type.startsWith('image/') || /\.(jpe?g|png|webp|bmp|gif)$/i.test(file.name);
}

function preventDefault(event) {
  event.preventDefault();
  event.stopPropagation();
}

function attachDropEvents() {
  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, preventDefault, false);
  });

  dropZone.addEventListener('dragover', () => {
    dropZone.classList.add('drag-over');
  });

  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('drag-over');
  });

  dropZone.addEventListener('drop', (event) => {
    dropZone.classList.remove('drag-over');
    const items = event.dataTransfer.files;
    if (items.length) {
      updateSelection(items);
    }
  });
}

function init() {
  attachDropEvents();

  fileInput.addEventListener('change', () => {
    updateSelection(fileInput.files);
  });

  referenceInput.addEventListener('change', async () => {
    const [file] = Array.from(referenceInput.files || []);
    if (!file) {
      currentJpegProfile = null;
      referenceStatus.textContent = 'Opcional. Recomendado si ya tienes un JPG que la cámara sí reconoce.';
      return;
    }

    referenceStatus.textContent = `Analizando ${file.name}...`;

    try {
      currentJpegProfile = await JpegProfile.fromReferenceFile(file);
      referenceStatus.textContent = `${file.name}: perfil JPEG cargado (${currentJpegProfile.summary()})`;
      downloadButton.disabled = true;
      if (zipBlobUrl) {
        URL.revokeObjectURL(zipBlobUrl);
        zipBlobUrl = null;
      }
    } catch (error) {
      currentJpegProfile = null;
      referenceInput.value = '';
      referenceStatus.textContent = `No se pudo usar ${file.name}: ${error.message}`;
    }
  });

  document.querySelectorAll('input[name="resizeMode"]').forEach((input) => {
    input.addEventListener('change', () => {
      const item = getActiveItem();
      if (!item) return;
      item.resizeMode = input.value;
      renderThumbnailList();
      renderPreview();
    });
  });

  rotateLeftButton.addEventListener('click', () => rotateActiveItem(-90));
  rotateRightButton.addEventListener('click', () => rotateActiveItem(90));
  convertButton.addEventListener('click', convertAllFiles);
  downloadButton.addEventListener('click', () => {
    if (zipBlobUrl) {
      const anchor = document.createElement('a');
      anchor.href = zipBlobUrl;
      anchor.download = 'converted-images.zip';
      anchor.click();
    }
  });

  window.addEventListener('beforeunload', () => {
    cleanupItems();
    if (zipBlobUrl) {
      URL.revokeObjectURL(zipBlobUrl);
    }
  });

  renderPreview();
}

async function convertAllFiles() {
  if (!selectedItems.length) return;

  convertButton.disabled = true;
  downloadButton.disabled = true;
  fileInput.disabled = true;
  errorList.textContent = '';
  progressText.textContent = '0%';
  progressFill.style.width = '0%';

  const startNumber = Math.max(1, Number(startNumberInput.value) || 1);
  const total = selectedItems.length;
  const converted = [];
  const errors = [];

  try {
    for (let index = 0; index < total; index += 1) {
      const item = selectedItems[index];
      const outputName = makeOutputName(startNumber + index);
      try {
        const jpegBlob = await convertImage(item);
        converted.push({name: outputName, blob: jpegBlob});
        convertedCount.textContent = `${index + 1} / ${total} fotos convertidas`;
      } catch (error) {
        errors.push(`"${item.file.name}": ${error.message}`);
      }
      updateProgress(index + 1, total);
    }

    if (converted.length === 0) {
      progressText.textContent = 'No se pudieron convertir las imágenes';
      return;
    }

    try {
      const zipBlob = await createZip(converted);
      if (zipBlobUrl) {
        URL.revokeObjectURL(zipBlobUrl);
      }
      zipBlobUrl = URL.createObjectURL(zipBlob);
      downloadButton.disabled = false;
    } catch (zipError) {
      errorList.innerHTML = `<div>Error al generar ZIP: ${zipError.message}</div>`;
      progressText.textContent = 'Error al generar ZIP';
    }

    convertedCount.textContent = `${converted.length} fotos convertidas`;
    if (errors.length) {
      errorList.innerHTML = `${errorList.innerHTML}${errors.map(text => `<div>${text}</div>`).join('')}`;
    }
  } catch (error) {
    errorList.innerHTML = `<div>Error inesperado: ${error.message}</div>`;
    progressText.textContent = 'Error inesperado';
  } finally {
    convertButton.disabled = false;
    fileInput.disabled = false;
  }
}

function cleanupItems() {
  selectedItems.forEach(item => URL.revokeObjectURL(item.previewUrl));
  selectedItems = [];
  activeIndex = -1;
  if (zipBlobUrl) {
    URL.revokeObjectURL(zipBlobUrl);
    zipBlobUrl = null;
  }
}

function getActiveItem() {
  if (activeIndex < 0 || activeIndex >= selectedItems.length) return null;
  return selectedItems[activeIndex];
}

function setActiveIndex(index) {
  if (index < 0 || index >= selectedItems.length) return;
  activeIndex = index;
  renderThumbnailList();
  syncControlsFromActiveItem();
  renderPreview();
}

function rotateActiveItem(delta) {
  const item = getActiveItem();
  if (!item) return;
  item.rotation = (item.rotation + delta + 360) % 360;
  renderThumbnailList();
  renderPreview();
}

function syncControlsFromActiveItem() {
  const item = getActiveItem();
  activeControls.hidden = !item;
  if (!item) return;

  document.querySelectorAll('input[name="resizeMode"]').forEach((input) => {
    input.checked = input.value === item.resizeMode;
  });
}

function renderThumbnailList() {
  if (!selectedItems.length) {
    thumbnailList.className = 'thumbnail-list empty-state';
    thumbnailList.textContent = 'Aún no hay fotos seleccionadas';
    return;
  }

  thumbnailList.className = 'thumbnail-list';
  thumbnailList.innerHTML = '';

  selectedItems.forEach((item, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `thumb-button${index === activeIndex ? ' is-active' : ''}`;
    button.addEventListener('click', () => setActiveIndex(index));

    const img = document.createElement('img');
    img.className = 'thumb-image';
    img.src = item.previewUrl;
    img.alt = item.file.name;

    const text = document.createElement('div');
    text.className = 'thumb-text';

    const name = document.createElement('span');
    name.className = 'thumb-name';
    name.textContent = item.file.name;

    const meta = document.createElement('span');
    meta.className = 'thumb-meta';
    meta.textContent = `${describeResizeMode(item.resizeMode)} | rotación ${item.rotation}°`;

    text.append(name, meta);
    button.append(img, text);
    thumbnailList.append(button);
  });
}

function renderPreview() {
  const item = getActiveItem();
  const ctx = previewCanvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
  drawTransparencyGrid(ctx, previewCanvas.width, previewCanvas.height);

  if (!item) {
    previewMeta.textContent = 'Selecciona una imagen para revisar cómo quedará.';
    activeImageInfo.textContent = '';
    return;
  }

  previewMeta.textContent = item.file.name;
  activeImageInfo.textContent = `${describeResizeMode(item.resizeMode)} | rotación ${item.rotation}° | nombre final según el número inicial`;

  drawPreviewFromUrl(item.previewUrl, item)
    .catch(() => {
      ctx.fillStyle = '#b91c1c';
      ctx.font = '18px sans-serif';
      ctx.fillText('No se pudo cargar la previsualización', 24, 40);
    });
}

async function drawPreviewFromUrl(url, options) {
  const image = await loadImage(url);
  const ctx = previewCanvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
  drawImageToCanvas(ctx, image, options);
}

function makeOutputName(number) {
  const padded = String(number).padStart(5, '0');
  return `IMG${padded}.JPG`;
}

function updateProgress(done, total) {
  const percent = Math.round((done / total) * 100);
  progressFill.style.width = `${percent}%`;
  progressText.textContent = `${percent}%`;
}

async function convertImage(item) {
  const image = await loadImage(item.previewUrl);
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 480;
  const ctx = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });

  drawImageToCanvas(ctx, image, item);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const jpegBytes = JpegEncoder.encode(
    imageData.data,
    canvas.width,
    canvas.height,
    74,
    currentJpegProfile || JpegProfile.createDefault(74)
  );
  return new Blob([jpegBytes], { type: 'image/jpeg' });
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('No se pudo cargar la imagen'));
    image.src = url;
  });
}

function drawImageToCanvas(ctx, image, options) {
  const canvas = ctx.canvas;
  const sourceWidth = image.naturalWidth;
  const sourceHeight = image.naturalHeight;

  if (!sourceWidth || !sourceHeight) {
    throw new Error('Imagen inválida');
  }

  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((options.rotation * Math.PI) / 180);

  const rotated = options.rotation % 180 !== 0;
  const orientedWidth = rotated ? sourceHeight : sourceWidth;
  const orientedHeight = rotated ? sourceWidth : sourceHeight;

  if (options.resizeMode === 'stretch') {
    ctx.drawImage(image, -canvas.width / 2, -canvas.height / 2, canvas.width, canvas.height);
    ctx.restore();
    return;
  }

  const scale = options.resizeMode === 'fit'
    ? Math.min(canvas.width / orientedWidth, canvas.height / orientedHeight)
    : Math.max(canvas.width / orientedWidth, canvas.height / orientedHeight);

  const drawWidth = Math.round(sourceWidth * scale);
  const drawHeight = Math.round(sourceHeight * scale);

  ctx.drawImage(image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  ctx.restore();
}

function describeResizeMode(mode) {
  if (mode === 'fit') return 'Mantener imagen completa';
  if (mode === 'stretch') return 'Expandir para ajustar';
  return 'Recortar para llenar';
}

function drawTransparencyGrid(ctx, width, height) {
  ctx.save();
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, width, height);
  for (let y = 0; y < height; y += 24) {
    for (let x = (Math.floor(y / 24) % 2) * 24; x < width; x += 48) {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(x, y, 24, 24);
    }
  }
  ctx.restore();
}

class JpegProfile {
  constructor(config) {
    this.dqtSegments = config.dqtSegments;
    this.dhtSegments = config.dhtSegments;
    this.quantizationTables = config.quantizationTables;
    this.quantizationTablesByIndex = config.quantizationTablesByIndex;
    this.huffmanDefinitions = config.huffmanDefinitions;
    this.huffmanEncoders = config.huffmanEncoders;
    this.frameComponents = config.frameComponents;
    this.scanComponents = config.scanComponents;
    this.scanComponentMap = new Map(config.scanComponents.map(component => [component.id, component]));
  }

  static createDefault(quality) {
    const quantizationTables = JpegEncoder.makeQuantizationTables(quality);
    const quantizationTablesByIndex = new Map([
      [0, quantizationTables.luminance],
      [1, quantizationTables.chrominance]
    ]);
    const dqtSegments = [
      [{ precision: 0, tableId: 0, values: quantizationTables.luminance }],
      [{ precision: 0, tableId: 1, values: quantizationTables.chrominance }]
    ];
    const huffmanDefinitions = [
      { classId: 0, tableId: 0, bits: JpegEncoder.DC_LUMINANCE_BITS.slice(1), values: JpegEncoder.DC_VALUES.slice() },
      { classId: 1, tableId: 0, bits: JpegEncoder.AC_LUMINANCE_BITS.slice(1), values: JpegEncoder.AC_LUMINANCE_VALUES.slice() },
      { classId: 0, tableId: 1, bits: JpegEncoder.DC_CHROMINANCE_BITS.slice(1), values: JpegEncoder.DC_VALUES.slice() },
      { classId: 1, tableId: 1, bits: JpegEncoder.AC_CHROMINANCE_BITS.slice(1), values: JpegEncoder.AC_CHROMINANCE_VALUES.slice() }
    ];
    const huffmanEncoders = new Map(
      huffmanDefinitions.map(definition => [
        `${definition.classId}:${definition.tableId}`,
        JpegEncoder.buildHuffmanTableFromLengths(definition.bits, definition.values)
      ])
    );
    const dhtSegments = huffmanDefinitions.map(definition => [definition]);

    return new JpegProfile({
      dqtSegments,
      dhtSegments,
      quantizationTables,
      quantizationTablesByIndex,
      huffmanDefinitions,
      huffmanEncoders,
      frameComponents: [
        { id: 1, sampling: 0x22, quantizationTableId: 0 },
        { id: 2, sampling: 0x11, quantizationTableId: 1 },
        { id: 3, sampling: 0x11, quantizationTableId: 1 }
      ],
      scanComponents: [
        { id: 1, dcTableId: 0, acTableId: 0 },
        { id: 2, dcTableId: 1, acTableId: 1 },
        { id: 3, dcTableId: 1, acTableId: 1 }
      ]
    });
  }

  static async fromReferenceFile(file) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    return JpegProfile.fromBytes(bytes);
  }

  static fromBytes(bytes) {
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) {
      throw new Error('El archivo de referencia no es un JPEG válido');
    }

    const dqtSegments = [];
    const dhtSegments = [];
    const quantizationTablesByIndex = new Map();
    const huffmanDefinitions = [];
    const huffmanEncoders = new Map();
    let frameComponents = null;
    let scanComponents = null;
    let offset = 2;

    while (offset < bytes.length) {
      while (offset < bytes.length && bytes[offset] === 0xff) {
        offset += 1;
      }
      if (offset >= bytes.length) break;

      const marker = 0xff00 | bytes[offset];
      offset += 1;
      if (marker === 0xffd9 || marker === 0xffda) {
        if (marker === 0xffda) {
          const length = JpegProfile.readWord(bytes, offset);
          scanComponents = JpegProfile.parseSos(bytes, offset + 2, length - 2);
        }
        break;
      }

      const length = JpegProfile.readWord(bytes, offset);
      const segmentOffset = offset + 2;
      const segmentLength = length - 2;

      if (marker === 0xffdb) {
        const segmentTables = JpegProfile.parseDqt(bytes, segmentOffset, segmentLength);
        dqtSegments.push(segmentTables);
        segmentTables.forEach(table => {
          quantizationTablesByIndex.set(table.tableId, table.values);
        });
      } else if (marker === 0xffc4) {
        const segmentDefs = JpegProfile.parseDht(bytes, segmentOffset, segmentLength);
        dhtSegments.push(segmentDefs);
        segmentDefs.forEach(definition => {
          huffmanDefinitions.push(definition);
          huffmanEncoders.set(
            `${definition.classId}:${definition.tableId}`,
            JpegEncoder.buildHuffmanTableFromLengths(definition.bits, definition.values)
          );
        });
      } else if (marker === 0xffc0) {
        frameComponents = JpegProfile.parseSof0(bytes, segmentOffset, segmentLength);
      }

      offset += length;
    }

    if (!frameComponents || !scanComponents) {
      throw new Error('El JPG de referencia no trae cabeceras baseline utilizables');
    }

    const yFrame = frameComponents[0];
    const cbFrame = frameComponents[1];
    if (!yFrame || !cbFrame) {
      throw new Error('El JPG de referencia no tiene componentes YCbCr esperados');
    }

    const luminance = quantizationTablesByIndex.get(yFrame.quantizationTableId);
    const chrominance = quantizationTablesByIndex.get(cbFrame.quantizationTableId);
    if (!luminance || !chrominance) {
      throw new Error('No se encontraron tablas de cuantización completas en el JPG de referencia');
    }

    return new JpegProfile({
      dqtSegments,
      dhtSegments,
      quantizationTables: { luminance, chrominance },
      quantizationTablesByIndex,
      huffmanDefinitions,
      huffmanEncoders,
      frameComponents,
      scanComponents
    });
  }

  static readWord(bytes, offset) {
    return (bytes[offset] << 8) | bytes[offset + 1];
  }

  static parseDqt(bytes, offset, length) {
    const tables = [];
    let cursor = offset;
    const end = offset + length;

    while (cursor < end) {
      const info = bytes[cursor];
      const precision = info >> 4;
      const tableId = info & 0x0f;
      cursor += 1;
      const values = new Array(64);

      for (let index = 0; index < 64; index += 1) {
        values[JpegEncoder.ZIGZAG[index]] = precision === 0
          ? bytes[cursor + index]
          : JpegProfile.readWord(bytes, cursor + index * 2);
      }

      cursor += precision === 0 ? 64 : 128;
      tables.push({ precision, tableId, values });
    }

    return tables;
  }

  static parseDht(bytes, offset, length) {
    const definitions = [];
    let cursor = offset;
    const end = offset + length;

    while (cursor < end) {
      const info = bytes[cursor];
      const classId = info >> 4;
      const tableId = info & 0x0f;
      cursor += 1;
      const bits = Array.from(bytes.slice(cursor, cursor + 16));
      cursor += 16;
      const valueCount = bits.reduce((sum, count) => sum + count, 0);
      const values = Array.from(bytes.slice(cursor, cursor + valueCount));
      cursor += valueCount;
      definitions.push({ classId, tableId, bits, values });
    }

    return definitions;
  }

  static parseSof0(bytes, offset, length) {
    const componentCount = bytes[offset + 5];
    const components = [];
    let cursor = offset + 6;
    const end = offset + length;

    while (cursor + 2 < end && components.length < componentCount) {
      components.push({
        id: bytes[cursor],
        sampling: bytes[cursor + 1],
        quantizationTableId: bytes[cursor + 2]
      });
      cursor += 3;
    }

    return components;
  }

  static parseSos(bytes, offset, length) {
    const componentCount = bytes[offset];
    const components = [];
    let cursor = offset + 1;
    const end = offset + length;

    while (cursor + 1 < end && components.length < componentCount) {
      const selectors = bytes[cursor + 1];
      components.push({
        id: bytes[cursor],
        dcTableId: selectors >> 4,
        acTableId: selectors & 0x0f
      });
      cursor += 2;
    }

    return components;
  }

  summary() {
    const dqtCount = this.dqtSegments.reduce((count, segment) => count + segment.length, 0);
    const dhtCount = this.huffmanDefinitions.length;
    return `${dqtCount} DQT, ${dhtCount} DHT`;
  }

  getFrameComponent(index) {
    return this.frameComponents[index];
  }

  getScanComponent(componentId) {
    return this.scanComponentMap.get(componentId);
  }

  getHuffmanEncoder(classId, tableId) {
    return this.huffmanEncoders.get(`${classId}:${tableId}`);
  }
}

class JpegEncoder {
  static encode(rgbaData, width, height, quality, profile) {
    if (width !== 640 || height !== 480) {
      throw new Error('El tamaño de salida debe ser 640x480');
    }

    const activeProfile = profile || JpegProfile.createDefault(quality);
    const yFrame = activeProfile.getFrameComponent(0);
    const cbFrame = activeProfile.getFrameComponent(1);
    const crFrame = activeProfile.getFrameComponent(2);
    const yScan = activeProfile.getScanComponent(yFrame.id);
    const cbScan = activeProfile.getScanComponent(cbFrame.id);
    const crScan = activeProfile.getScanComponent(crFrame.id);
    const writer = new JpegBitWriter();
    const previousDc = [0, 0, 0];

    JpegEncoder.writeMarker(writer, 0xffd8);
    JpegEncoder.writeApp0(writer);
    JpegEncoder.writeDqt(writer, activeProfile);
    JpegEncoder.writeSof0(writer, width, height, activeProfile.frameComponents);
    JpegEncoder.writeDht(writer, activeProfile);
    JpegEncoder.writeSos(writer, activeProfile.scanComponents);

    for (let y = 0; y < height; y += 16) {
      for (let x = 0; x < width; x += 16) {
        const mcu = JpegEncoder.readMcu420(rgbaData, width, x, y);
        for (let blockIndex = 0; blockIndex < 4; blockIndex += 1) {
          previousDc[0] = JpegEncoder.encodeBlock(
            writer,
            mcu.yBlocks[blockIndex],
            activeProfile.quantizationTablesByIndex.get(yFrame.quantizationTableId),
            previousDc[0],
            activeProfile.getHuffmanEncoder(0, yScan.dcTableId),
            activeProfile.getHuffmanEncoder(1, yScan.acTableId)
          );
        }

        previousDc[1] = JpegEncoder.encodeBlock(
          writer,
          mcu.cbBlock,
          activeProfile.quantizationTablesByIndex.get(cbFrame.quantizationTableId),
          previousDc[1],
          activeProfile.getHuffmanEncoder(0, cbScan.dcTableId),
          activeProfile.getHuffmanEncoder(1, cbScan.acTableId)
        );
        previousDc[2] = JpegEncoder.encodeBlock(
          writer,
          mcu.crBlock,
          activeProfile.quantizationTablesByIndex.get(crFrame.quantizationTableId),
          previousDc[2],
          activeProfile.getHuffmanEncoder(0, crScan.dcTableId),
          activeProfile.getHuffmanEncoder(1, crScan.acTableId)
        );
      }
    }

    writer.flushScanBits();
    JpegEncoder.writeMarker(writer, 0xffd9);
    return new Uint8Array(writer.bytes);
  }

  static makeQuantizationTables(quality) {
    const clampedQuality = Math.min(100, Math.max(1, Math.round(quality)));
    const scale = clampedQuality < 50 ? Math.floor(5000 / clampedQuality) : 200 - clampedQuality * 2;
    const luminanceBase = [
      16, 11, 10, 16, 24, 40, 51, 61,
      12, 12, 14, 19, 26, 58, 60, 55,
      14, 13, 16, 24, 40, 57, 69, 56,
      14, 17, 22, 29, 51, 87, 80, 62,
      18, 22, 37, 56, 68, 109, 103, 77,
      24, 35, 55, 64, 81, 104, 113, 92,
      49, 64, 78, 87, 103, 121, 120, 101,
      72, 92, 95, 98, 112, 100, 103, 99
    ];
    const chrominanceBase = [
      17, 18, 24, 47, 99, 99, 99, 99,
      18, 21, 26, 66, 99, 99, 99, 99,
      24, 26, 56, 99, 99, 99, 99, 99,
      47, 66, 99, 99, 99, 99, 99, 99,
      99, 99, 99, 99, 99, 99, 99, 99,
      99, 99, 99, 99, 99, 99, 99, 99,
      99, 99, 99, 99, 99, 99, 99, 99,
      99, 99, 99, 99, 99, 99, 99, 99
    ];

    return {
      luminance: luminanceBase.map(value => JpegEncoder.scaleQuantizationValue(value, scale)),
      chrominance: chrominanceBase.map(value => JpegEncoder.scaleQuantizationValue(value, scale))
    };
  }

  static scaleQuantizationValue(value, scale) {
    return Math.min(255, Math.max(1, Math.floor((value * scale + 50) / 100)));
  }

  static buildHuffmanTable(bits, values) {
    return JpegEncoder.buildHuffmanTableFromLengths(bits.slice(1), values);
  }

  static buildHuffmanTableFromLengths(bitCounts, values) {
    const table = new Map();
    let code = 0;
    let valueIndex = 0;

    for (let length = 1; length <= 16; length += 1) {
      for (let count = 0; count < bitCounts[length - 1]; count += 1) {
        table.set(values[valueIndex], { code, length });
        code += 1;
        valueIndex += 1;
      }
      code <<= 1;
    }

    return table;
  }

  static readMcu420(rgbaData, imageWidth, startX, startY) {
    const yBlocks = [
      new Float64Array(64),
      new Float64Array(64),
      new Float64Array(64),
      new Float64Array(64)
    ];
    const cbBlock = new Float64Array(64);
    const crBlock = new Float64Array(64);

    for (let y = 0; y < 16; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        const pixelOffset = ((startY + y) * imageWidth + startX + x) * 4;
        const r = rgbaData[pixelOffset];
        const g = rgbaData[pixelOffset + 1];
        const b = rgbaData[pixelOffset + 2];
        const blockIndex = (y >= 8 ? 2 : 0) + (x >= 8 ? 1 : 0);
        const blockOffset = (y % 8) * 8 + (x % 8);
        yBlocks[blockIndex][blockOffset] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
      }
    }

    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        let cb = 0;
        let cr = 0;
        for (let dy = 0; dy < 2; dy += 1) {
          for (let dx = 0; dx < 2; dx += 1) {
            const pixelOffset = ((startY + y * 2 + dy) * imageWidth + startX + x * 2 + dx) * 4;
            const r = rgbaData[pixelOffset];
            const g = rgbaData[pixelOffset + 1];
            const b = rgbaData[pixelOffset + 2];
            cb += -0.168736 * r - 0.331264 * g + 0.5 * b;
            cr += 0.5 * r - 0.418688 * g - 0.081312 * b;
          }
        }
        cbBlock[y * 8 + x] = cb / 4;
        crBlock[y * 8 + x] = cr / 4;
      }
    }

    return { yBlocks, cbBlock, crBlock };
  }

  static encodeBlock(writer, block, quantizationTable, previousDc, dcTable, acTable) {
    const quantized = JpegEncoder.forwardDctAndQuantize(block, quantizationTable);
    const zz = new Int16Array(64);
    for (let index = 0; index < 64; index += 1) {
      zz[index] = quantized[JpegEncoder.ZIGZAG[index]];
    }

    const dcDiff = zz[0] - previousDc;
    JpegEncoder.writeHuffmanValue(writer, dcTable, JpegEncoder.getCategory(dcDiff));
    JpegEncoder.writeAmplitude(writer, dcDiff);

    let zeroRun = 0;
    for (let index = 1; index < 64; index += 1) {
      const value = zz[index];
      if (value === 0) {
        zeroRun += 1;
        continue;
      }

      while (zeroRun > 15) {
        JpegEncoder.writeHuffmanValue(writer, acTable, 0xf0);
        zeroRun -= 16;
      }

      const category = JpegEncoder.getCategory(value);
      JpegEncoder.writeHuffmanValue(writer, acTable, (zeroRun << 4) | category);
      JpegEncoder.writeAmplitude(writer, value);
      zeroRun = 0;
    }

    if (zeroRun > 0) {
      JpegEncoder.writeHuffmanValue(writer, acTable, 0x00);
    }

    return zz[0];
  }

  static forwardDctAndQuantize(block, quantizationTable) {
    const output = new Int16Array(64);

    for (let v = 0; v < 8; v += 1) {
      for (let u = 0; u < 8; u += 1) {
        let sum = 0;
        for (let y = 0; y < 8; y += 1) {
          for (let x = 0; x < 8; x += 1) {
            sum += block[y * 8 + x] * JpegEncoder.COSINE[u][x] * JpegEncoder.COSINE[v][y];
          }
        }
        const cu = u === 0 ? JpegEncoder.INV_SQRT2 : 1;
        const cv = v === 0 ? JpegEncoder.INV_SQRT2 : 1;
        const dctValue = 0.25 * cu * cv * sum;
        const tableIndex = v * 8 + u;
        output[tableIndex] = Math.round(dctValue / quantizationTable[tableIndex]);
      }
    }

    return output;
  }

  static getCategory(value) {
    if (value === 0) return 0;
    return Math.floor(Math.log2(Math.abs(value))) + 1;
  }

  static writeAmplitude(writer, value) {
    const category = JpegEncoder.getCategory(value);
    if (category === 0) return;
    const bits = value < 0 ? value - 1 + (1 << category) : value;
    writer.writeBits(bits, category);
  }

  static writeHuffmanValue(writer, table, value) {
    const entry = table.get(value);
    if (!entry) {
      throw new Error(`Tabla Huffman incompleta para valor ${value}`);
    }
    writer.writeBits(entry.code, entry.length);
  }

  static writeMarker(writer, marker) {
    writer.writeByte((marker >> 8) & 0xff);
    writer.writeByte(marker & 0xff);
  }

  static writeApp0(writer) {
    JpegEncoder.writeMarker(writer, 0xffe0);
    writer.writeWord(16);
    writer.writeByte(0x4a);
    writer.writeByte(0x46);
    writer.writeByte(0x49);
    writer.writeByte(0x46);
    writer.writeByte(0x00);
    writer.writeByte(0x01);
    writer.writeByte(0x01);
    writer.writeByte(0x00);
    writer.writeWord(1);
    writer.writeWord(1);
    writer.writeByte(0);
    writer.writeByte(0);
  }

  static writeDqt(writer, profile) {
    profile.dqtSegments.forEach(segment => {
      JpegEncoder.writeMarker(writer, 0xffdb);
      const length = 2 + segment.reduce((sum, table) => sum + 1 + (table.precision === 0 ? 64 : 128), 0);
      writer.writeWord(length);

      segment.forEach(table => {
        writer.writeByte((table.precision << 4) | table.tableId);
        for (let index = 0; index < 64; index += 1) {
          const value = table.values[JpegEncoder.ZIGZAG[index]];
          if (table.precision === 0) {
            writer.writeByte(value);
          } else {
            writer.writeWord(value);
          }
        }
      });
    });
  }

  static writeSof0(writer, width, height, frameComponents) {
    JpegEncoder.writeMarker(writer, 0xffc0);
    writer.writeWord(17);
    writer.writeByte(8);
    writer.writeWord(height);
    writer.writeWord(width);
    writer.writeByte(frameComponents.length);
    frameComponents.forEach(component => {
      writer.writeByte(component.id);
      writer.writeByte(component.sampling);
      writer.writeByte(component.quantizationTableId);
    });
  }

  static writeDht(writer, profile) {
    profile.dhtSegments.forEach(segment => {
      JpegEncoder.writeMarker(writer, 0xffc4);
      const length = 2 + segment.reduce((sum, definition) => sum + 1 + 16 + definition.values.length, 0);
      writer.writeWord(length);

      segment.forEach(definition => {
        writer.writeByte((definition.classId << 4) | definition.tableId);
        definition.bits.forEach(value => writer.writeByte(value));
        definition.values.forEach(value => writer.writeByte(value));
      });
    });
  }

  static writeSos(writer, scanComponents) {
    JpegEncoder.writeMarker(writer, 0xffda);
    writer.writeWord(12);
    writer.writeByte(scanComponents.length);
    scanComponents.forEach(component => {
      writer.writeByte(component.id);
      writer.writeByte((component.dcTableId << 4) | component.acTableId);
    });
    writer.writeByte(0);
    writer.writeByte(63);
    writer.writeByte(0);
  }
}

JpegEncoder.INV_SQRT2 = 1 / Math.sqrt(2);
JpegEncoder.COSINE = Array.from({ length: 8 }, (_, u) => (
  Array.from({ length: 8 }, (_, x) => Math.cos(((2 * x + 1) * u * Math.PI) / 16))
));
JpegEncoder.ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10,
  17, 24, 32, 25, 18, 11, 4, 5,
  12, 19, 26, 33, 40, 48, 41, 34,
  27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36,
  29, 22, 15, 23, 30, 37, 44, 51,
  58, 59, 52, 45, 38, 31, 39, 46,
  53, 60, 61, 54, 47, 55, 62, 63
];
JpegEncoder.DC_VALUES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
JpegEncoder.DC_LUMINANCE_BITS = [0, 0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
JpegEncoder.DC_CHROMINANCE_BITS = [0, 0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0];
JpegEncoder.AC_LUMINANCE_BITS = [0, 0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d];
JpegEncoder.AC_CHROMINANCE_BITS = [0, 0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77];
JpegEncoder.AC_LUMINANCE_VALUES = [
  0x01, 0x02,
  0x03,
  0x00, 0x04, 0x11,
  0x05, 0x12, 0x21,
  0x31, 0x41,
  0x06, 0x13, 0x51, 0x61,
  0x07, 0x22, 0x71,
  0x14, 0x32, 0x81, 0x91, 0xa1,
  0x08, 0x23, 0x42, 0xb1, 0xc1,
  0x15, 0x52, 0xd1, 0xf0,
  0x24, 0x33, 0x62, 0x72,
  0x82,
  0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a,
  0x25, 0x26, 0x27, 0x28, 0x29, 0x2a,
  0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a,
  0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a,
  0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a,
  0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a,
  0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a,
  0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a,
  0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a,
  0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa,
  0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba,
  0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca,
  0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda,
  0xe1, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea,
  0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa
];
JpegEncoder.AC_CHROMINANCE_VALUES = [
  0x00, 0x01,
  0x02,
  0x03, 0x11,
  0x04, 0x05, 0x21, 0x31,
  0x06, 0x12, 0x41, 0x51,
  0x07, 0x61, 0x71,
  0x13, 0x22, 0x32, 0x81,
  0x08, 0x14, 0x42, 0x91, 0xa1, 0xb1, 0xc1,
  0x09, 0x23, 0x33, 0x52, 0xf0,
  0x15, 0x62, 0x72, 0xd1,
  0x0a, 0x16, 0x24, 0x34,
  0xe1,
  0x25, 0xf1,
  0x17, 0x18, 0x19, 0x1a,
  0x26, 0x27, 0x28, 0x29, 0x2a,
  0x35, 0x36, 0x37, 0x38, 0x39, 0x3a,
  0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a,
  0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a,
  0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a,
  0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a,
  0x82, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a,
  0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a,
  0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa,
  0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba,
  0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca,
  0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda,
  0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea,
  0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa
];

class JpegBitWriter {
  constructor() {
    this.bytes = [];
    this.bitBuffer = 0;
    this.bitCount = 0;
  }

  writeByte(value) {
    this.bytes.push(value & 0xff);
  }

  writeWord(value) {
    this.writeByte((value >> 8) & 0xff);
    this.writeByte(value & 0xff);
  }

  writeBits(value, length) {
    for (let index = length - 1; index >= 0; index -= 1) {
      this.bitBuffer = (this.bitBuffer << 1) | ((value >> index) & 1);
      this.bitCount += 1;
      if (this.bitCount === 8) {
        this.writeScanByte(this.bitBuffer);
        this.bitBuffer = 0;
        this.bitCount = 0;
      }
    }
  }

  writeScanByte(value) {
    this.writeByte(value);
    if (value === 0xff) {
      this.writeByte(0x00);
    }
  }

  flushScanBits() {
    if (this.bitCount === 0) return;
    const paddingLength = 8 - this.bitCount;
    const padding = (1 << paddingLength) - 1;
    this.writeScanByte((this.bitBuffer << paddingLength) | padding);
    this.bitBuffer = 0;
    this.bitCount = 0;
  }
}

async function createZip(entries) {
  const writer = new ZipWriter();
  for (const entry of entries) {
    const buffer = new Uint8Array(await entry.blob.arrayBuffer());
    writer.add(entry.name, buffer);
  }
  const zipData = writer.finish();
  return new Blob([zipData], { type: 'application/zip' });
}

class ZipWriter {
  constructor() {
    this.files = [];
    this.offset = 0;
    this.crcTable = ZipWriter.makeCrcTable();
  }

  static makeCrcTable() {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) {
        c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      table[n] = c;
    }
    return table;
  }

  crc32(data) {
    let crc = 0xffffffff;
    for (let i = 0; i < data.length; i += 1) {
      crc = this.crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  add(filename, data) {
    const nameBytes = new TextEncoder().encode(filename);
    const crc = this.crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const view = new DataView(localHeader.buffer);
    view.setUint32(0, 0x04034b50, true);       // signature
    view.setUint16(4, 20, true);               // version needed
    view.setUint16(6, 0, true);                // flags
    view.setUint16(8, 0, true);                // compression method (0=store)
    view.setUint16(10, 0, true);               // mod time
    view.setUint16(12, 0, true);               // mod date
    view.setUint32(14, crc, true);             // crc32
    view.setUint32(18, data.length, true);    // compressed size
    view.setUint32(22, data.length, true);    // uncompressed size
    view.setUint16(26, nameBytes.length, true); // filename length
    view.setUint16(28, 0, true);               // extra field length
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cdView = new DataView(centralHeader.buffer);
    cdView.setUint32(0, 0x02014b50, true);     // signature
    cdView.setUint16(4, 20, true);             // version made by
    cdView.setUint16(6, 20, true);             // version needed
    cdView.setUint16(8, 0, true);              // flags
    cdView.setUint16(10, 0, true);             // compression method (0=store)
    cdView.setUint16(12, 0, true);             // mod time
    cdView.setUint16(14, 0, true);             // mod date
    cdView.setUint32(16, crc, true);           // crc32
    cdView.setUint32(20, data.length, true);   // compressed size
    cdView.setUint32(24, data.length, true);   // uncompressed size
    cdView.setUint16(28, nameBytes.length, true); // filename length
    cdView.setUint16(30, 0, true);             // extra field length
    cdView.setUint16(32, 0, true);             // file comment length
    cdView.setUint16(34, 0, true);             // disk number start
    cdView.setUint16(36, 0, true);             // internal file attributes
    cdView.setUint32(38, 0, true);             // external file attributes
    cdView.setUint32(42, this.offset, true);   // relative offset of local header
    centralHeader.set(nameBytes, 46);

    this.files.push({ localHeader, data, centralHeader });
    this.offset += localHeader.byteLength + data.length;
  }

  finish() {
    const centralSize = this.files.reduce((sum, file) => sum + file.centralHeader.byteLength, 0);
    const totalSize = this.offset + centralSize + 22;
    const output = new Uint8Array(totalSize);
    let pointer = 0;

    for (const file of this.files) {
      output.set(file.localHeader, pointer);
      pointer += file.localHeader.byteLength;
      output.set(file.data, pointer);
      pointer += file.data.length;
    }

    const centralDirOffset = pointer;
    for (const file of this.files) {
      output.set(file.centralHeader, pointer);
      pointer += file.centralHeader.byteLength;
    }

    const endRecord = new DataView(output.buffer, pointer, 22);
    endRecord.setUint32(0, 0x06054b50, true);
    endRecord.setUint16(4, 0, true);
    endRecord.setUint16(6, 0, true);
    endRecord.setUint16(8, this.files.length, true);
    endRecord.setUint16(10, this.files.length, true);
    endRecord.setUint32(12, centralSize, true);
    endRecord.setUint32(16, centralDirOffset, true);
    endRecord.setUint16(20, 0, true);

    return output;
  }
}

init();
