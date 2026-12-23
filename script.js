
const gallery = document.getElementById("gallery");
const photoForm = document.getElementById("photoForm");
const statusText = document.getElementById("status");

let storageFolder = null;
let storageMode = null;
let photos = [];
let selectedPhotos = [];
let currentMode = "";
let editingId = null;

const DB_NAME = "PhotoGalleryDB";
const STORE_NAME = "gallery";
const DB_FILE = "gallery-data.json";

let db;
let activeImageUrls = [];

// -------------------------
// INDEXEDDB BROWSER STORAGE
// -------------------------

function openDatabase() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);

        request.onupgradeneeded = () => {
            const database = request.result;

            if (!database.objectStoreNames.contains(STORE_NAME)) {
                database.createObjectStore(STORE_NAME);
            }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function browserGet() {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, "readonly");
        const request = transaction.objectStore(STORE_NAME).get("photos");

        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
    });
}

function browserSet(data) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, "readwrite");

        transaction.objectStore(STORE_NAME).put(data, "photos");

        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
    });
}

async function useBrowserStorage() {
    try {
        db = await openDatabase();
        storageFolder = null;
        storageMode = "browser";

        photos = await browserGet();

        await renderGallery();

        statusText.textContent =
            "Browser storage active. Photos are saved in this browser on this device.";

    } catch (error) {
        alert("Unable to open browser storage: " + error.message);
    }
}

// -------------------------
// EXTERNAL FOLDER STORAGE
// -------------------------

async function selectExternalStorage() {
    if (!window.showDirectoryPicker) {
        alert(
            "Your browser does not support direct folder storage. " +
            "Use Browser Storage instead."
        );
        return;
    }

    try {
        storageFolder = await window.showDirectoryPicker({
            mode: "readwrite"
        });

        storageMode = "external";

        await loadExternalGallery();

        statusText.textContent =
            "External folder storage connected successfully.";

    } catch (error) {
        if (error.name !== "AbortError") {
            alert("Unable to access folder: " + error.message);
        }
    }
}

async function loadExternalGallery() {
    photos = [];

    try {
        const handle = await storageFolder.getFileHandle(DB_FILE);
        const file = await handle.getFile();

        const savedData = JSON.parse(await file.text());

        photos = Array.isArray(savedData) ? savedData : [];

    } catch (error) {
        photos = [];
    }

    await renderGallery();
}

async function saveExternalGallery() {
    const handle = await storageFolder.getFileHandle(DB_FILE, {
        create: true
    });

    const writable = await handle.createWritable();

    const savedData = photos.map(photo => ({
        id: photo.id,
        name: photo.name,
        fileName: photo.fileName
    }));

    await writable.write(JSON.stringify(savedData, null, 2));
    await writable.close();
}

// -------------------------
// SAVE DATA
// -------------------------

async function saveGallery() {
    if (storageMode === "external") {
        await saveExternalGallery();
    } else if (storageMode === "browser") {
        await browserSet(photos);
    }
}

// -------------------------
// IMAGE HELPERS
// -------------------------

function createId() {
    return Date.now().toString() +
        Math.random().toString(16).slice(2);
}

function clearImageUrls() {
    for (const url of activeImageUrls) {
        URL.revokeObjectURL(url);
    }

    activeImageUrls = [];
}

async function getPhotoBlob(photo) {
    if (storageMode === "browser") {
        return photo.blob;
    }

    const handle = await storageFolder.getFileHandle(photo.fileName);
    return await handle.getFile();
}

async function getImageURL(photo) {
    const blob = await getPhotoBlob(photo);
    const url = URL.createObjectURL(blob);

    activeImageUrls.push(url);

    return url;
}

// -------------------------
// DISPLAY GALLERY
// -------------------------

async function renderGallery() {
    clearImageUrls();
    gallery.innerHTML = "";

    for (const photo of photos) {
        const card = document.createElement("div");
        card.className = "card";

        if (selectedPhotos.includes(photo.id)) {
            card.classList.add("selected");
        }

        const img = document.createElement("img");
        img.alt = photo.name;

        try {
            img.src = await getImageURL(photo);
        } catch (error) {
            img.alt = "Image unavailable";
        }

        const name = document.createElement("div");
        name.className = "photo-name";
        name.textContent = photo.name;

        card.appendChild(img);
        card.appendChild(name);

        card.addEventListener("click", () => {
            if (currentMode === "edit") {
                openEditForm(photo);
            }

            if (currentMode === "delete") {
                toggleSelection(photo.id);
            }
        });

        gallery.appendChild(card);
    }
}

// -------------------------
// ADD PHOTO
// -------------------------

async function addPhoto(name, file) {
    const id = createId();

    if (storageMode === "external") {
        const extension = file.name.split(".").pop();
        const fileName = id + "." + extension;

        const handle = await storageFolder.getFileHandle(fileName, {
            create: true
        });

        const writable = await handle.createWritable();

        await writable.write(file);
        await writable.close();

        photos.push({
            id,
            name,
            fileName
        });

    } else {
        photos.push({
            id,
            name,
            blob: file
        });
    }

    await saveGallery();
}

// -------------------------
// EDIT PHOTO
// -------------------------

function openEditForm(photo) {
    editingId = photo.id;

    document.getElementById("photoName").value = photo.name;
    document.getElementById("photoFile").value = "";

    document.getElementById("fileHint").textContent =
        "Choose a new image only if you want to replace the current one.";

    openForm("Edit Photo");
}

async function updatePhoto(name, file) {
    const photo = photos.find(item => item.id === editingId);

    if (!photo) {
        throw new Error("Photo not found.");
    }

    photo.name = name;

    if (file) {
        if (storageMode === "external") {
            const oldFileName = photo.fileName;
            const extension = file.name.split(".").pop();
            const newFileName = photo.id + "." + extension;

            const handle = await storageFolder.getFileHandle(newFileName, {
                create: true
            });

            const writable = await handle.createWritable();

            await writable.write(file);
            await writable.close();

            photo.fileName = newFileName;

            if (oldFileName !== newFileName) {
                try {
                    await storageFolder.removeEntry(oldFileName);
                } catch (error) {
                    console.warn("Old image file could not be removed.", error);
                }
            }

        } else {
            photo.blob = file;
        }
    }

    await saveGallery();
}

// -------------------------
// DELETE PHOTOS
// -------------------------

async function deleteSelectedPhotos() {
    const selected = [...selectedPhotos];

    for (const id of selected) {
        const photo = photos.find(item => item.id === id);

        if (photo && storageMode === "external") {
            try {
                await storageFolder.removeEntry(photo.fileName);
            } catch (error) {
                console.warn("Could not remove image file.", error);
            }
        }
    }

    photos = photos.filter(photo => !selected.includes(photo.id));

    await saveGallery();

    stopSelection();

    statusText.textContent = "Selected photos deleted.";
}

// -------------------------
// SELECTION MODE
// -------------------------

function toggleSelection(id) {
    if (selectedPhotos.includes(id)) {
        selectedPhotos = selectedPhotos.filter(item => item !== id);
    } else {
        selectedPhotos.push(id);
    }

    renderGallery();
    updateSelectionText();
}

function updateSelectionText() {
    document.getElementById("selectionText").textContent =
        selectedPhotos.length + " photo(s) selected.";
}

function startSelection(mode) {
    if (!storageMode) {
        alert("Please select a storage option first.");
        return;
    }

    closeForm();

    currentMode = mode;
    selectedPhotos = [];

    document.getElementById("selectionPanel").classList.remove("hidden");

    document.getElementById("confirmBtn").classList.toggle(
        "hidden",
        mode !== "delete"
    );

    document.getElementById("selectionText").textContent =
        mode === "edit"
            ? "Select one photo to edit."
            : "Select the photos you want to delete.";

    renderGallery();
}

function stopSelection() {
    currentMode = "";
    selectedPhotos = [];

    document.getElementById("selectionPanel").classList.add("hidden");

    renderGallery();
}

// -------------------------
// FORM
// -------------------------

function openForm(title) {
    photoForm.classList.remove("hidden");
    document.getElementById("formTitle").textContent = title;
}

function closeForm() {
    photoForm.classList.add("hidden");

    document.getElementById("photoName").value = "";
    document.getElementById("photoFile").value = "";

    document.getElementById("fileHint").textContent =
        "Choose an image from your device.";

    editingId = null;
}

// -------------------------
// BUTTON EVENTS
// -------------------------

document.getElementById("storageBtn").addEventListener(
    "click",
    selectExternalStorage
);

document.getElementById("browserStorageBtn").addEventListener(
    "click",
    useBrowserStorage
);

document.getElementById("addBtn").addEventListener("click", () => {
    if (!storageMode) {
        alert("Please select a storage option first.");
        return;
    }

    stopSelection();
    closeForm();
    openForm("Add Photo");
});

document.getElementById("editBtn").addEventListener("click", () => {
    startSelection("edit");
});

document.getElementById("deleteBtn").addEventListener("click", () => {
    startSelection("delete");
});

// -------------------------
// SAVE BUTTON
// -------------------------

document.getElementById("saveBtn").addEventListener("click", async () => {
    if (!storageMode) return;

    const name = document.getElementById("photoName").value.trim();
    const file = document.getElementById("photoFile").files[0];

    if (!name) {
        alert("Please enter a photo name.");
        return;
    }

    if (!editingId && !file) {
        alert("Please select a photo.");
        return;
    }

    try {
        if (editingId) {
            await updatePhoto(name, file);
        } else {
            await addPhoto(name, file);
        }

        closeForm();
        stopSelection();

        await renderGallery();

        statusText.textContent = "Gallery saved successfully.";

    } catch (error) {
        alert("Unable to save photo: " + error.message);
    }
});

// -------------------------
// CANCEL BUTTONS
// -------------------------

document.getElementById("cancelBtn").addEventListener(
    "click",
    closeForm
);

document.getElementById("cancelSelectionBtn").addEventListener(
    "click",
    stopSelection
);

// -------------------------
// CONFIRM DELETE
// -------------------------

document.getElementById("confirmBtn").addEventListener(
    "click",
    async () => {
        if (currentMode !== "delete") return;

        if (selectedPhotos.length === 0) {
            alert("Please select at least one photo.");
            return;
        }

        const confirmed = confirm(
            "Are you sure you want to delete the selected photos?"
        );

        if (confirmed) {
            try {
                await deleteSelectedPhotos();
            } catch (error) {
                alert("Unable to delete photos: " + error.message);
            }
        }
    }
);
