import { SignIn, SignOut } from '@phosphor-icons/react';

// The arrows for arriving and leaving are always bold, wherever they show, so the pair looks the same on every screen.
export const CheckInIcon = (props) => <SignIn {...props} weight="bold" />;
export const CheckOutIcon = (props) => <SignOut {...props} weight="bold" />;
