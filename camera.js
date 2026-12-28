navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 640 } })
  .then(s => { document.querySelector('video').srcObject = s; })
  .catch(() => { document.body.innerHTML = '<p>Camera blocked</p>'; });
