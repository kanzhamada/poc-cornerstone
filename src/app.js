import {
  RenderingEngine,
  Enums,
  volumeLoader,
  metaData,
  init as csInit,
} from '@cornerstonejs/core';
import {
  init as csToolsInit,
  addTool,
  WindowLevelTool,
  ZoomTool,
  PanTool,
  LengthTool,
  ProbeTool,
  ToolGroupManager,
  Enums as csToolsEnums,
} from '@cornerstonejs/tools';
import * as cornerstoneDICOMImageLoader from '@cornerstonejs/dicom-image-loader';

// Filepath: src/app.js
// Purpose: Initialize Cornerstone3D, configure DICOM Image Loader, and load the first DICOM image.
// Cornerstone Dependency: @cornerstonejs/core, @cornerstonejs/tools, @cornerstonejs/dicom-image-loader

let renderingEngine;
let toolGroup;
const viewportId = 'CT_STACK';
const renderingEngineId = 'myRenderingEngine';

async function initCornerstone() {
  await csInit();
  await csToolsInit();

  // Configure Web Worker
  // The worker is built by esbuild to public/decodeImageFrameWorker.js
  cornerstoneDICOMImageLoader.init({
    maxWebWorkers: navigator.hardwareConcurrency || 1,
  });
  
  // Explicitly set worker config if needed, but often defaults work if path matches.
  // Generally for WADO loader:
  // cornerstoneDICOMImageLoader.webWorkerManager.initialize({
  //   maxWebWorkers: navigator.hardwareConcurrency || 1,
  //   startWebWorkersOnDemand: true,
  //   webWorkerPath: './decodeImageFrameWorker.js',
  //   taskConfiguration: {
  //       'decodeTask': {
  //           initializeCodecsOnStartup: false,
  //           usePDFJS: false,
  //           strict: false,
  //       },
  //   },
  // });
}

function initTools() {
  addTool(WindowLevelTool);
  addTool(ZoomTool);
  addTool(PanTool);
  addTool(LengthTool);
  addTool(ProbeTool);

  const toolGroupId = 'myToolGroup';
  toolGroup = ToolGroupManager.createToolGroup(toolGroupId);

  toolGroup.addTool(WindowLevelTool.toolName);
  toolGroup.addTool(ZoomTool.toolName);
  toolGroup.addTool(PanTool.toolName);
  toolGroup.addTool(LengthTool.toolName);
  toolGroup.addTool(ProbeTool.toolName);

  // Set initial active tools
  toolGroup.setToolActive(WindowLevelTool.toolName, {
    bindings: [{ mouseButton: csToolsEnums.MouseBindings.Primary }],
  });
  toolGroup.setToolActive(PanTool.toolName, {
    bindings: [{ mouseButton: csToolsEnums.MouseBindings.Auxiliary }],
  });
  toolGroup.setToolActive(ZoomTool.toolName, {
    bindings: [{ mouseButton: csToolsEnums.MouseBindings.Secondary }],
  });
}

async function setupViewport() {
  const element = document.getElementById('dicomImage');
  renderingEngine = new RenderingEngine(renderingEngineId);

  const viewportInput = {
    viewportId,
    type: Enums.ViewportType.STACK,
    element,
    defaultOptions: {
      background: [0, 0, 0],
    },
  };

  renderingEngine.enableElement(viewportInput);
  toolGroup.addViewport(viewportId, renderingEngineId);
}


function setupSidebar(instances) {
  const listElement = document.getElementById('image-list');
  listElement.innerHTML = ''; // Clear loading message

  if (instances.length === 0) {
      listElement.innerHTML = '<li class="loading-paramHelper">No instances found.</li>';
      return;
  }

  instances.forEach((instance, index) => {
    const li = document.createElement('li');
    li.className = 'image-item';
    li.textContent = `Instance ${instance.instance_number} (${instance.original_file_name})`;
    li.dataset.index = index;
    
    // Store full instance data or just rely on index access to main array
    li.addEventListener('click', () => loadExampleImage(instances, index));
    listElement.appendChild(li);
  });
}

function updateActiveState(index, filename) {
  // Update List UI
  document.querySelectorAll('.image-item').forEach(item => {
    item.classList.remove('active');
    if (parseInt(item.dataset.index) === index) {
      item.classList.add('active');
    }
  });

  // Update Header
  document.getElementById('active-image-name').textContent = filename;
}


async function loadExampleImage(instances, index) {
  const loadingIndicator = document.getElementById('loading-indicator');
  const instance = instances[index];
  
  if (!instance) return;

  // Use original file name for display, but sas_url for loading
  updateActiveState(index, instance.original_file_name);

  try {
    loadingIndicator.style.display = 'block';
    loadingIndicator.classList.remove('hidden');
    
    const startTime = performance.now();

    // Prepare Image IDs
    // The SAS URL is already a full URL, we just need to prefix with wadouri:
    // UPDATE: We route via our local proxy to avoid CORS
    const proxyUrl = `${window.location.origin}/api/proxy/image?url=${encodeURIComponent(instance.sas_url)}`;
    const imageIds = [`wadouri:${proxyUrl}`];
    
    const viewport = renderingEngine.getViewport(viewportId);

    // Optimization: Stack Viewport
    await viewport.setStack(imageIds, 0);

    viewport.render();
    
    const endTime = performance.now();
    console.log(`Time to First Image (${instance.original_file_name}): ${(endTime - startTime).toFixed(2)} ms`);

    // Update Overlay
    document.getElementById('patient-name').textContent = 'Anonymized';
    document.getElementById('patient-id').textContent = 'ID: DOC-00' + instance.instance_number;
    
  } catch (error) {
    console.error('Error loading image:', error);
    alert('Error loading image. Check console.');
  } finally {
    loadingIndicator.style.display = 'none';
    loadingIndicator.classList.add('hidden');
  }
}

function setupToolbar() {
    const buttons = document.querySelectorAll('.tool-btn');
    buttons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            const toolName = btn.dataset.tool;
            if(!toolName) return;

            // Deactivate current primary tool
            const currentActive = document.querySelector('.tool-btn.active');
            if(currentActive) currentActive.classList.remove('active');
            
            btn.classList.add('active');

            // Logic to switch active primary tool
            toolGroup.setToolActive(toolName, {
                bindings: [{ mouseButton: csToolsEnums.MouseBindings.Primary }],
            });
        });
    });
}

async function fetchSeriesData(seriesId) {
    const listElement = document.getElementById('image-list');
    listElement.innerHTML = '<li class="loading-param">Loading instances...</li>';
    

    try {
        // Fetch page 1, size 100 via our Proxy
        const response = await fetch(`/api/external/reports/instances_paginated/${seriesId}?page=1&page_size=20`);
        const data = await response.json();
        
        console.log('Fetched Data:', data);


        if (data.instances && data.instances.length > 0) {
            setupSidebar(data.instances);
            // Load first image
            loadExampleImage(data.instances, 0);
        } else {
             listElement.innerHTML = '<li class="loading-paramHelper">No instances found for this Series ID.</li>';
        }

    } catch (error) {
        console.error('Failed to fetch series:', error);
        listElement.innerHTML = '<li class="loading-paramHelper error">Error fetching series. Check console.</li>';
    }
}

async function run() {
  try {
    await initCornerstone();
    initTools();
    await setupViewport();
    setupToolbar();

    // Setup Validation / Load Button
    const loadBtn = document.getElementById('load-series-btn');
    const seriesInput = document.getElementById('series-id-input');

    if (loadBtn && seriesInput) {
        loadBtn.addEventListener('click', () => {
            const seriesId = seriesInput.value.trim();
            if (seriesId) {
                fetchSeriesData(seriesId);
            } else {
                alert('Please enter a Series ID');
            }
        });
    }

  } catch (err) {
    console.error('Initialization failed', err);
  }
}

run();

