(function(root){
  const bucket='tracker-images',maxInput=10*1024*1024,maxUpload=5*1024*1024;
  class ImageStore{
    constructor(){this.cache=new Map();this.pending=new Map();}
    storage(){if(!root.trackerClient)throw new Error('Дождитесь подключения к общей базе.');return root.trackerClient.storage.from(bucket);}
    async prepare(file){
      if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('Выберите PNG, JPG или WebP.');
      if(!file.size||file.size>maxInput)throw new Error('Картинка должна быть не больше 10 МБ.');
      let bitmap;
      try{bitmap=await createImageBitmap(file);}catch{throw new Error('Не удалось прочитать картинку. Выберите другой файл.');}
      try{
        const scale=Math.min(1,2000/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
        canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
        canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.9));
        if(!blob||blob.size>maxUpload)throw new Error('Не удалось подготовить картинку. Попробуйте файл поменьше.');
        return blob;
      }finally{bitmap.close();}
    }
    async upload(file){
      const blob=await this.prepare(file),extension=blob.type==='image/webp'?'webp':'png';
      const path=root.TRACKER_CLOUD.boardId+'/'+crypto.randomUUID()+'.'+extension;
      const {error}=await this.storage().upload(path,blob,{contentType:blob.type,cacheControl:'3600',upsert:false});
      if(error)throw new Error('Не удалось загрузить картинку. Проверьте соединение и попробуйте ещё раз.');
      return path;
    }
    async url(path){
      const cached=this.cache.get(path);if(cached&&cached.until>Date.now())return cached.url;
      if(this.pending.has(path))return this.pending.get(path);
      const promise=(async()=>{
        const {data,error}=await this.storage().createSignedUrl(path,3600);
        if(error||!data?.signedUrl)throw new Error('Картинка недоступна');
        this.cache.set(path,{url:data.signedUrl,until:Date.now()+45*60*1000});return data.signedUrl;
      })();
      this.pending.set(path,promise);try{return await promise;}finally{this.pending.delete(path);}
    }
    hydrate(editor){
      for(const img of editor.querySelectorAll('img[data-tracker-image]')){
        const path=img.dataset.trackerImage;
        if(!root.TrackerRichText.imagePath(path)||img.dataset.imageStatus==='loading')continue;
        const cached=this.cache.get(path);
        if(img.dataset.imageStatus==='ready'&&cached?.until>Date.now())continue;
        img.dataset.imageStatus='loading';
        this.url(path).then(url=>{
          if(!editor.contains(img))return;
          img.onload=()=>{img.dataset.imageStatus='ready';img.removeAttribute('title');};
          img.onerror=()=>{img.dataset.imageStatus='error';img.title='Не удалось открыть картинку. Откройте подробности ещё раз.';this.cache.delete(path);};
          img.src=url;
        }).catch(()=>{if(editor.contains(img)){img.dataset.imageStatus='error';img.title='Не удалось открыть картинку. Проверьте соединение и откройте подробности ещё раз.';}});
      }
    }
  }
  root.TrackerImages={create:()=>new ImageStore()};
})(globalThis);
