'use strict';

// --- THREE.JS MODULES ---
// Ensure THREE, OrbitControls, and SunCalc are loaded in your HTML.

// --- 3D & ENVIRONMENT GLOBALS ---
let scene, camera, renderer, controls;
let sunLight;
const date = new Date();
let rainParticles, rainGeometry;
const plants = [];
const seasonalColors = {
    spring: new THREE.Color("#7aa06a"),
    summer: new THREE.Color("#6a915d"),
    fall: new THREE.Color("#b8860b"),
    winter: new THREE.Color("#a9a9a9")
};

// --- APPLICATION STATE ---
let activeTool = 'tool:select';

// --- UI ELEMENT SELECTORS ---
const statusEl = document.querySelector('[data-status]');
const toastContainer = document.querySelector('.toast');
const seasonWeatherControls = document.querySelector('.season-weather-controls');



// --- 3D CANVAS INITIALIZATION ---
function initThreeJS() {
    const canvas = document.getElementById("gardenCanvas");
    if (!canvas) {
        console.error("3D Canvas not found!");
        return;
    }

    // Scene
    scene = new THREE.Scene();

    // Camera
    camera = new THREE.PerspectiveCamera(75, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
    camera.position.set(10, 15, 20);
    camera.lookAt(0, 0, 0);

    // Renderer
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.shadowMap.enabled = true; // Enable shadows

    // Camera Controls
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.screenSpacePanning = false;
    controls.minDistance = 5;
    controls.maxDistance = 100;
    controls.maxPolarAngle = Math.PI / 2.1;

    // --- Skybox & Fog ---
    const cubeLoader = new THREE.CubeTextureLoader();
    const skyTexture = cubeLoader.load([
        'https://threejs.org/examples/textures/cube/skyboxsun25deg/px.jpg',
        'https://threejs.org/examples/textures/cube/skyboxsun25deg/nx.jpg',
        'https://threejs.org/examples/textures/cube/skyboxsun25deg/py.jpg',
        'https://threejs.org/examples/textures/cube/skyboxsun25deg/ny.jpg',
        'https://threejs.org/examples/textures/cube/skyboxsun25deg/pz.jpg',
        'https://threejs.org/examples/textures/cube/skyboxsun25deg/nz.jpg'
    ]);
    scene.background = skyTexture;
    scene.fog = new THREE.Fog(0xa3c2cc, 100, 300);

    // --- Lighting ---
    sunLight = new THREE.DirectionalLight(0xffffff, 1);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 0.5;
    sunLight.shadow.camera.far = 500;
    scene.add(sunLight);

    scene.ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
    scene.add(scene.ambientLight);

    // --- Ground & Objects ---
    const textureLoader = new THREE.TextureLoader();
    textureLoader.load(
        "https://threejs.org/examples/textures/terrain/grasslight-big.jpg",
        (texture) => {
            texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
            texture.repeat.set(20, 20);
            const groundMaterial = new THREE.MeshLambertMaterial({ map: texture });
            const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), groundMaterial);
            ground.rotation.x = -Math.PI / 2;
            ground.receiveShadow = true;
            scene.add(ground);

            // Create a 3D Grass Bed
            const bedGeometry = new THREE.BoxGeometry(12, 1, 7);
            const bedTexture = texture.clone();
            bedTexture.needsUpdate = true;
            bedTexture.repeat.set(2, 1);
            const bedMaterial = new THREE.MeshLambertMaterial({ map: bedTexture });
            const grassBed = new THREE.Mesh(bedGeometry, bedMaterial);
            grassBed.position.set(-5, 0.5, 5);
            grassBed.castShadow = true;
            grassBed.name = "plant";
            scene.add(grassBed);
            plants.push(grassBed);
            updatePlantColors('summer');
        }
    );

    // Handle window resizing
    window.addEventListener("resize", onWindowResize);
    onWindowResize();

    // Start animation loop and initial setup
    animate();
    updateSunPosition();
    setWeather('sunny');
    console.log("Three.js canvas initialized with environmental effects.");
}

function onWindowResize() {
    const canvas = document.getElementById("gardenCanvas");
    if (!canvas) return;
    const container = canvas.parentElement;
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
}

// --- PLANT & OBJECT FUNCTIONS ---
function addPlant(plantId, position) {
    const plantData = plantLibrary[plantId];
    if (!plantData) return;

    let plantObject;

    if (plantData.modelType === 'image') {
        // Create a 3D model from the 2D image
        const textureLoader = new THREE.TextureLoader();
        const texture = textureLoader.load(plantData.modelUrl);
        
        const material = new THREE.MeshLambertMaterial({
            map: texture,
            transparent: true,
            alphaTest: 0.5, // This makes the black background disappear
            side: THREE.DoubleSide
        });

        const geometry = new THREE.PlaneGeometry(plantData.spread, plantData.height);
        
        const plantGroup = new THREE.Group();

        const plane1 = new THREE.Mesh(geometry, material);
        plane1.castShadow = true;
        
        const plane2 = new THREE.Mesh(geometry, material);
        plane2.rotation.y = Math.PI / 2; // Rotate to form a '+' shape
        plane2.castShadow = true;

        plantGroup.add(plane1);
        plantGroup.add(plane2);
        
        plantObject = plantGroup;
        plantObject.position.y = plantData.height / 2;

    } else {
        // Create a primitive placeholder shape
        const geometry = new THREE.CylinderGeometry(plantData.spread / 2, plantData.spread / 2, plantData.height, 8);
        const material = new THREE.MeshLambertMaterial({ color: seasonalColors.summer });
        const plantMesh = new THREE.Mesh(geometry, material);
        plantMesh.castShadow = true;
        plantMesh.position.y = plantData.height / 2;
        plantObject = plantMesh;
    }

    plantObject.position.add(position);
    plantObject.userData = { id: plantId, type: 'plant', ...plantData };
    plantObject.name = plantData.name;

    plants.push(plantObject);
    scene.add(plantObject);
    selectObject(plantObject);
}


function addBed(position) {
    const bedGeometry = new THREE.BoxGeometry(5, 0.2, 3);
    const bedMaterial = new THREE.MeshLambertMaterial({ color: 0x6b4a2c }); // Mulch color
    const bedMesh = new THREE.Mesh(bedGeometry, bedMaterial);
    bedMesh.position.copy(position);
    bedMesh.position.y += 0.1;
    bedMesh.castShadow = true;
    bedMesh.receiveShadow = true;
    bedMesh.userData = { type: 'bed' };
    bedMesh.name = 'Garden Bed';
    scene.add(bedMesh);
    selectObject(bedMesh);
}

function selectObject(object) {
    if (selectedObject) {
        // Revert highlight on previous selection
        if (selectedObject.type === 'Group') {
            selectedObject.children.forEach(child => child.material.emissive.setHex(0x000000));
        } else {
             selectedObject.material.emissive.setHex(0x000000);
        }
    }
    
    selectedObject = object;

    if (selectedObject) {
        // Apply highlight to new selection
         if (selectedObject.type === 'Group') {
            selectedObject.children.forEach(child => child.material.emissive.setHex(0x555555));
        } else {
            selectedObject.material.emissive.setHex(0x555555);
        }
        updateInfoPanel(selectedObject);
    } else {
        updateInfoPanel(null);
    }
}

// --- UI & INFO PANEL ---
function updateInfoPanel(object) {
    if (object && object.userData.type === 'plant') {
        plantPropertiesPanel.style.display = 'block';
        selectionPanel.style.display = 'block';
        
        selectionPanel.querySelector('[data-action="prop:name"]').value = object.name;
        plantPropertiesPanel.querySelector('[data-action="plant:species"]').value = object.userData.name;
        plantPropertiesPanel.querySelector('[data-action="plant:height"]').value = object.userData.height;
        plantPropertiesPanel.querySelector('[data-action="plant:width"]').value = object.userData.spread;

    } else if (object) {
        plantPropertiesPanel.style.display = 'none';
        selectionPanel.style.display = 'block';
        selectionPanel.querySelector('[data-action="prop:name"]').value = object.name;
    } else {
        plantPropertiesPanel.style.display = 'none';
        selectionPanel.style.display = 'none';
    }
}


// --- DYNAMIC ENVIRONMENT FUNCTIONS ---

function updateSunPosition() {
    const latitude = 28.5355; // Noida, India
    const longitude = 77.3910;
    const sunPos = SunCalc.getPosition(date, latitude, longitude);
    const altitude = sunPos.altitude;
    const azimuth = sunPos.azimuth;

    const x = -Math.cos(azimuth) * Math.cos(altitude);
    const y = -Math.sin(altitude);
    const z = -Math.sin(azimuth) * Math.cos(altitude);

    if (sunLight) {
        sunLight.position.set(x, y, z).normalize();
    }

    if (altitude > 0) {
        sunLight.intensity = 1;
        scene.ambientLight.intensity = 0.5;
        if (altitude < 0.2) {
            sunLight.color.setHSL(0.08, 1, 0.7);
        } else {
            sunLight.color.setHSL(0.1, 1, 0.95);
        }
    } else {
        sunLight.intensity = 0;
        scene.ambientLight.intensity = 0.1;
    }
}

function createRain() {
    if (rainParticles) scene.remove(rainParticles);
    rainGeometry = new THREE.BufferGeometry();
    const vertices = [];
    const particleCount = 5000;
    for (let i = 0; i < particleCount; i++) {
        vertices.push(
            Math.random() * 200 - 100,
            Math.random() * 100,
            Math.random() * 200 - 100
        );
    }
    rainGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    const rainMaterial = new THREE.PointsMaterial({
        color: 0xaaaaaa,
        size: 0.3,
        transparent: true,
        opacity: 0.7
    });
    rainParticles = new THREE.Points(rainGeometry, rainMaterial);
    scene.add(rainParticles);
}

function updatePlantColors(season) {
    if (!seasonalColors[season]) return;
    const newColor = seasonalColors[season];
    plants.forEach(plant => {
        plant.material.color.set(newColor);
    });
    toast(`Season changed to ${season}`, 'info');
}

function setWeather(weather) {
    if (rainParticles) {
        scene.remove(rainParticles);
        rainParticles = null;
    }

    switch (weather) {
        case 'sunny':
            sunLight.intensity = 1;
            scene.ambientLight.intensity = 0.5;
            scene.fog.color.set(0xa3c2cc);
            scene.fog.near = 100;
            scene.fog.far = 300;
            break;
        case 'rainy':
            sunLight.intensity = 0.3;
            scene.ambientLight.intensity = 0.2;
            scene.fog.color.set(0x556677);
            scene.fog.near = 10;
            scene.fog.far = 150;
            createRain();
            break;
        case 'cloudy':
            sunLight.intensity = 0.5;
            scene.ambientLight.intensity = 0.3;
            scene.fog.color.set(0x8899aa);
            scene.fog.near = 50;
            scene.fog.far = 200;
            break;
    }
}

// --- ANIMATION LOOP ---
function animate() {
    requestAnimationFrame(animate);
    controls.update();

    if (rainParticles) {
        const positions = rainGeometry.attributes.position.array;
        for (let i = 0; i < positions.length; i += 3) {
            positions[i + 1] -= 0.2;
            if (positions[i + 1] < -10) {
                positions[i + 1] = 100;
            }
        }
        rainGeometry.attributes.position.needsUpdate = true;
    }

    renderer.render(scene, camera);
}


// --- UI INTERACTIVITY ---

function toast(message, type = 'info') {
    const el = document.createElement('div');
    el.className = `msg ${type}`;
    el.textContent = message;
    toastContainer.appendChild(el);
    setTimeout(() => {
        el.classList.add('fade-out');
        setTimeout(() => el.remove(), 300);
    }, 2500);
}

function updateStatus(message) {
    statusEl.textContent = message;
}

function handleToolSelect(toolId) {
    activeTool = toolId;
    updateStatus(`Tool changed to: ${toolId.split(':')[1]}`);
    toast(`Selected ${toolId.split(':')[1]} tool`);
}

// --- EVENT LISTENERS ---

// Combined Season and Weather Controls
seasonWeatherControls.addEventListener('click', (e) => {
    const clickedButton = e.target.closest('.tab-btn');
    if (!clickedButton) return;

    const group = clickedButton.parentElement;
    group.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    clickedButton.classList.add('active');

    const activeSeasonBtn = seasonWeatherControls.querySelector('.season-tabs .active');
    const activeWeatherBtn = seasonWeatherControls.querySelector('.weather-tabs .active');

    if (activeSeasonBtn) {
        const season = activeSeasonBtn.dataset.season;
        updatePlantColors(season);
    }
    if (activeWeatherBtn) {
        const weather = activeWeatherBtn.dataset.weather;
        setWeather(weather);
    }
});

// Centralized Click Handler for all data-action buttons
document.addEventListener('click', async (e) => {
    const element = e.target.closest('[data-action]');
    if (!element) return;
    const action = element.getAttribute('data-action');

    // Tool selection
    if (action.startsWith('tool:')) {
        handleExclusiveSelection(element, '[data-action^="tool:"]');
        handleToolSelect(action);
        return;
    }

    // Other actions
    switch (action) {
        case 'file:new':
            toast('New file created (placeholder)');
            break;
        case 'file:open':
            toast('File opened (placeholder)');
            break;
        case 'file:save':
            toast('File saved (placeholder)');
            break;
        case 'edit:undo':
            toast('Undo (placeholder)');
            break;
        case 'edit:redo':
            toast('Redo (placeholder)');
            break;
        case 'view:grid':
            handleToggleButton(element);
            toast('Grid toggled (placeholder)');
            break;
        case 'export:image':
            toast('Exporting image (placeholder)');
            break;
        // Add more cases for other actions here
    }
});

function handleExclusiveSelection(element, selector) {
    document.querySelectorAll(selector).forEach(btn => btn.setAttribute('aria-pressed', 'false'));
    element.setAttribute('aria-pressed', 'true');
}

function handleToggleButton(element) {
    const pressed = element.getAttribute('aria-pressed') === 'true';
    element.setAttribute('aria-pressed', String(!pressed));
}

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', () => {
    if (typeof THREE === 'undefined' || typeof THREE.OrbitControls === 'undefined' || typeof SunCalc === 'undefined') {
        console.error("A required library (Three.js, OrbitControls, or SunCalc) is not loaded.");
        toast('Error: 3D library missing', 'danger');
        return;
    }
    initThreeJS();
    updateStatus('Ready');
    toast('Application loaded', 'success');
});
