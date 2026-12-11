import { ConceptList } from './concepts/List';
import { ConceptPage } from './concepts/Page';
import { useSub } from './concepts/shared';

export function ConceptsView() {
  const sub = useSub();
  return sub ? <ConceptPage id={sub} /> : <ConceptList />;
}
export { conceptLink, blankConcept } from './concepts/shared';
