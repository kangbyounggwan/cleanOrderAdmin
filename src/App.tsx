import { Routes, Route } from 'react-router-dom'
import { Toaster } from '@/components/ui/sonner'
import { Layout } from '@/components/layout/Layout'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { Login } from '@/pages/Login'
import { AuthCallback } from '@/pages/AuthCallback'
import { Dashboard } from '@/pages/Dashboard'
import { BulkUpload } from '@/pages/BulkUpload'
import { Orders } from '@/pages/Orders'
import { InProgressOrders } from '@/pages/InProgressOrders'
import { CompletedOrders } from '@/pages/CompletedOrders'
import { UserManagement } from '@/pages/UserManagement'
import { ChatManagement } from '@/pages/ChatManagement'

function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route path="/" element={<Dashboard />} />
          <Route path="/bulk-upload" element={<BulkUpload />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/orders/in-progress" element={<InProgressOrders />} />
          <Route path="/orders/completed" element={<CompletedOrders />} />
          <Route path="/users" element={<UserManagement />} />
          <Route path="/chat" element={<ChatManagement />} />
        </Route>
      </Routes>
      <Toaster position="top-right" />
    </>
  )
}

export default App
