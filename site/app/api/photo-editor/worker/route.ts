import {env} from '@/lib/space-env';
import {authorizePhotoStyleWorker,handlePhotoStyleWorker,photoStyleJobProblem} from '@/lib/photo-style-queue';

export async function POST(request:Request){
 if(!await authorizePhotoStyleWorker(request,env.PHOTO_STYLE_CODEX_TOKEN_SHA256))return photoStyleJobProblem('中转凭据无效。',403);
 if(!env.BUCKET)return photoStyleJobProblem('图片暂存不可用。',503);
 return handlePhotoStyleWorker(request,env.BUCKET);
}
