const { app, BrowserWindow, Menu, dialog, ipcMain, protocol } = require('electron');
const path = require('path');
const fs = require('fs');
const url = require('url');

// Keep a global reference of the window object to prevent garbage collection
let mainWindow;

function createWindow() {
  // Create the browser window
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false, // For security
      contextIsolation: true, // For security
      preload: path.join(__dirname, 'preload.js'), // Use preload script
      devTools: process.env.NODE_ENV === 'development' // Enable DevTools in dev mode
    },
    icon: path.join(__dirname, 'build/icon.ico')
  });

  // Load the index.html file
  mainWindow.loadFile(path.join(__dirname, 'public', 'files', 'html', 'index.html'));

  // Create custom menu
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Exit',
          click() {
            app.quit();
          }
        }
      ]
    },
    {
      label: 'Navigation',
      submenu: [
        {
          label: 'Home',
          click() {
            navigateToPage('index.html');
          }
        },
        {
          label: 'Generate Questions',
          click() {
            navigateToPage('generateQuestions.html');
          }
        },
        {
          label: 'Item Bank',
          click() {
            navigateToPage('itemBank.html');
          }
        },
        {
          label: 'QTI to PDF',
          click() {
            navigateToPage('qtiToPdf.html');
          }
        },
        {
          label: 'Quick Convert',
          click() {
            navigateToPage('quickConvert.html');
          }
        },
        {
          label: 'Reviews',
          click() {
            navigateToPage('reviews.html');
          }
        }
      ]
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'About',
          click() {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'About Exam Helper QTI',
              message: 'Exam Helper QTI v1.0.0\nCreated by Rob Thomas',
              buttons: ['OK']
            });
          }
        }
      ]
    }
  ];

  // In development mode, add DevTools
  if (process.env.NODE_ENV === 'development') {
    template.push({
      label: 'Developer',
      submenu: [
        { role: 'toggleDevTools' },
        { role: 'reload' }
      ]
    });
  }

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);

  // Function to navigate to different pages
  function navigateToPage(pageName) {
    const pageUrl = path.join(__dirname, 'public', 'files', 'html', pageName);
    mainWindow.loadFile(pageUrl);
  }

  // Listen for page navigation events from renderer
  ipcMain.on('navigate', (event, pageName) => {
    navigateToPage(pageName);
  });

  // Handle window closed event
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Handle URL clicks within the app
  mainWindow.webContents.on('will-navigate', (event, navUrl) => {
    // Intercept navigation events
    event.preventDefault();
    
    const parsedUrl = new URL(navUrl);
    
    // If it's an external URL, potentially open in external browser
    if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
      // Either open in external browser or block navigation
      dialog.showMessageBox({
        type: 'question',
        buttons: ['Yes', 'No'],
        message: 'Open this link in your browser?',
        detail: navUrl
      }).then(result => {
        if (result.response === 0) {
          require('electron').shell.openExternal(navUrl);
        }
      });
    } else if (parsedUrl.protocol === 'file:') {
      // Handle internal navigation to HTML files
      const filePath = url.fileURLToPath(navUrl);
      // Check if the file exists and is within our app directory
      if (fs.existsSync(filePath) && filePath.includes(path.join(__dirname, 'public', 'files', 'html'))) {
        mainWindow.loadFile(filePath);
      }
    }
  });
}

// Create window when Electron is ready
app.whenReady().then(() => {
  // Register protocol handler for file URLs
  protocol.registerFileProtocol('file', (request, callback) => {
    const pathname = decodeURI(request.url.replace('file:///', ''));
    callback({ path: pathname });
  });
  
  createWindow();

  // On macOS, recreate window when dock icon is clicked and no windows are open
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// Quit when all windows are closed, except on macOS
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Handle dialog events from renderer
ipcMain.handle('dialog:showOpenDialog', async (event, options) => {
  const result = await dialog.showOpenDialog(mainWindow, options);
  return result;
});

ipcMain.handle('dialog:showSaveDialog', async (event, options) => {
  const result = await dialog.showSaveDialog(mainWindow, options);
  return result;
});

// Handle app path request
ipcMain.handle('app:getAppPath', () => {
  return app.getAppPath();
});

// Add navigation handler
ipcMain.handle('navigate', (event, pageName) => {
  const pageUrl = path.join(__dirname, 'public', 'files', 'html', pageName);
  mainWindow.loadFile(pageUrl);
  return true;
});

// Handle file uploads tracking
ipcMain.handle('file:saveUpload', async (event, fileInfo) => {
  try {
    const uploadsDir = path.join(app.getPath('userData'), 'UploadedFiles');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    const timestamp = Date.now();
    const newFileName = `${timestamp}_${fileInfo.name}`;
    const destPath = path.join(uploadsDir, newFileName);
    
    if (fileInfo.path && fs.existsSync(fileInfo.path)) {
      fs.copyFileSync(fileInfo.path, destPath);
    } else if (fileInfo.buffer) {
      fs.writeFileSync(destPath, Buffer.from(fileInfo.buffer));
    } else {
      throw new Error('No valid file path or buffer provided');
    }
    
    const ext = path.extname(fileInfo.name).toLowerCase();
    let type = 'Other';
    if (['.csv', '.xls', '.xlsx'].includes(ext)) type = 'Spreadsheet';
    else if (['.zip'].includes(ext)) type = 'QTI Package';
    else if (['.pdf'].includes(ext)) type = 'PDF';
    
    const metaData = {
      id: newFileName,
      originalName: fileInfo.name,
      path: destPath,
      type: type,
      source: fileInfo.source || 'Unknown',
      size: fileInfo.size,
      timestamp: timestamp,
      uploadDate: new Date(timestamp).toISOString()
    };
    
    const metaPath = path.join(uploadsDir, 'metadata.json');
    let meta = [];
    if (fs.existsSync(metaPath)) {
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      } catch(e) {}
    }
    meta.push(metaData);
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
    
    return metaData;
  } catch (error) {
    console.error('Error saving upload:', error);
    return null;
  }
});

ipcMain.handle('file:getUploads', async () => {
  try {
    const metaPath = path.join(app.getPath('userData'), 'UploadedFiles', 'metadata.json');
    if (fs.existsSync(metaPath)) {
      return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    }
  } catch (error) {
    console.error('Error reading uploads metadata:', error);
  }
  return [];
});

ipcMain.handle('file:downloadUpload', async (event, sourcePath, originalName) => {
  try {
    const result = await dialog.showSaveDialog(mainWindow, {
      defaultPath: originalName
    });
    if (!result.canceled && result.filePath) {
      fs.copyFileSync(sourcePath, result.filePath);
      return true;
    }
  } catch (error) {
    console.error('Error downloading upload:', error);
  }
  return false;
});
