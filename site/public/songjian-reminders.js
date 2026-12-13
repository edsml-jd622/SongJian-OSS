self.addEventListener('push',e=>e.waitUntil(self.registration.showNotification('松间',{body:'新的私人简报已准备好，点按查看。',tag:'songjian-review'})));
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.openWindow('/space?section=overview&brief=1'))});
