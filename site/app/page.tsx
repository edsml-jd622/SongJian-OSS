import { readPublicPhotography } from '@/lib/photography-server';
import Gallery from './gallery';
import { photographyMetadata } from '@/lib/photography-metadata';
export const dynamic = 'force-dynamic';
export async function generateMetadata({searchParams}:{searchParams:Promise<{photo?:string}>}) {
 const [{portfolio}, query] = await Promise.all([readPublicPhotography(), searchParams]);
 return photographyMetadata(portfolio, undefined, query.photo);
}
export default async function Page() {
 const {photos,portfolio}=await readPublicPhotography();
 return <Gallery photos={photos} portfolio={portfolio}/>;
}
