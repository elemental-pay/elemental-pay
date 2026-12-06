import { generateStaticParamsFor, importPage } from 'nextra/pages';
import { useMDXComponents } from '../../../mdx-components';

export const generateStaticParams = generateStaticParamsFor('slug');
export const dynamicParams = false;

export async function generateMetadata({ params }) {
  const { slug } = await params;
  return (await importPage(slug)).metadata;
}

const Wrapper = useMDXComponents().wrapper;
export default async function Page({ params }) {
  const { slug } = await params;
  const { default: Content, toc, metadata, sourceCode } = await importPage(slug);
  return <Wrapper toc={toc} metadata={metadata} sourceCode={sourceCode}><Content /></Wrapper>;
}
