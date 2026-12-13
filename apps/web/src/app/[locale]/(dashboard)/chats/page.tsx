import { ChatsRoute } from '@/components/chats/chats-route';
import {
  placeholderMetadata,
  placeholderStaticParams,
  type PlaceholderRouteProps,
} from '@/components/dashboard/placeholder-route';

export const generateStaticParams = placeholderStaticParams;

export function generateMetadata(props: PlaceholderRouteProps) {
  return placeholderMetadata('chats', props);
}

export default function Page(props: PlaceholderRouteProps) {
  return <ChatsRoute {...props} />;
}
