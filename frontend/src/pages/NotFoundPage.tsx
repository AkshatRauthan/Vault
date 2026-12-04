import { Link } from 'react-router-dom';
import { ArrowLeft, FileQuestion } from 'lucide-react';
import { PublicLayout } from '../components/Layouts';

export function NotFoundPage() {
  return <PublicLayout><main className="not-found page-width"><FileQuestion size={28}/><div className="eyebrow">404 / NOT FOUND</div><h1>This page isn't in the record.</h1><p>The address may be incorrect, or the item may no longer be available.</p><Link className="button button-primary" to="/"><ArrowLeft size={16}/> Back to Vault</Link></main></PublicLayout>;
}
