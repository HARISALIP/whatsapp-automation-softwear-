import React, { useState, useEffect, useRef } from 'react';
import io from 'socket.io-client';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  QrCode, 
  Users, 
  MessageSquare, 
  Image as ImageIcon, 
  Play, 
  Pause, 
  CheckCircle, 
  Clock, 
  FileSpreadsheet, 
  Settings, 
  TrendingUp, 
  AlertCircle,
  AlertTriangle,
  Trash2,
  Save,
  FolderOpen,
  Shield,
  UserPlus,
  Edit,
  LogOut,
  Database
} from 'lucide-react';

const socket = io('http://localhost:5000');

export default function App() {
  const [qr, setQr] = useState(null);
  const [status, setStatus] = useState('Connecting to server...');
  const [contacts, setContacts] = useState([]);
  const [messageText, setMessageText] = useState('');
  const [dailyLimit, setDailyLimit] = useState(300);
  const [quotas, setQuotas] = useState({
    morning: 50,
    lunch: 100,
    break: 50,
    evening: 100,
    night: 300
  });
  const [isSending, setIsSending] = useState(false);
  const [progress, setProgress] = useState({ 
    current: 0, 
    total: 0, 
    sentToday: 0, 
    failedCount: 0,
    dailyLimit: 300, 
    hourlySent: 0,
    slots: {} 
  });
  const [logs, setLogs] = useState([]);
  const [imagePreview, setImagePreview] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [view, setView] = useState('dashboard'); // 'dashboard' or 'admin'
  const [adminUsers, setAdminUsers] = useState([]);
  const [authView, setAuthView] = useState('login'); // 'login' or 'register'
  const [authData, setAuthData] = useState({ email: '', password: '' });
  const [newUser, setNewUser] = useState({ email: '', password: '', months: '1', isAdmin: false });
  const [userExpiry, setUserExpiry] = useState(null);
  const [isTestingMode, setIsTestingMode] = useState(false); // NEW STATE
  const [datasets, setDatasets] = useState([]); // Master Library
  const logEndRef = useRef(null);

  useEffect(() => {
    socket.on('qr', (url) => { 
        setQr(url); 
        setStatus('Waiting for Scan');
    });
    socket.on('status', (s) => setStatus(s));
    socket.on('ready', () => { 
        setStatus('Connected'); 
        setQr(null); 
    });
    socket.on('contacts_loaded', (data) => setContacts(data));
    socket.on('progress', (p) => setProgress(p));
    socket.on('log', (l) => setLogs(prev => [l, ...prev].slice(0, 100)));
    socket.on('logs_history', (h) => setLogs(h));
    socket.on('sending_status', (s) => setIsSending(s.isSending));
    socket.on('datasets_updated', (d) => setDatasets(d));

    // Fetch initial state
    axios.get('http://localhost:5000/state')
      .then(res => {
          setContacts(res.data.contacts);
          setDailyLimit(res.data.dailyLimit);
          setProgress({ 
              current: res.data.currentIndex, 
              total: res.data.contacts.length,
              sentToday: res.data.sentToday,
              failedCount: res.data.failedCount || 0,
              dailyLimit: res.data.dailyLimit,
              slots: res.data.slots || {}
          });
          setIsSending(res.data.isSending);
          setMessageText(res.data.currentMessage || '');
          setCampaigns(res.data.campaigns || []);
          setDatasets(res.data.datasets || []);
      });

    return () => {
      socket.off('qr');
      socket.off('status');
      socket.off('ready');
      socket.off('contacts_loaded');
      socket.off('progress');
      socket.off('log');
    };
  }, []);

  const handleCsvUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('csvFile', file);
    try {
      const res = await axios.post('http://localhost:5000/upload-csv', formData);
      setLogs(prev => [`Loaded ${res.data.count} contacts from CSV`, ...prev]);
    } catch (err) {
      alert('Error uploading CSV');
    }
  };

  const downloadSampleCsv = () => {
    const csvContent = "data:text/csv;charset=utf-8,name,number\nJohn Doe,1234567890\nJane Smith,0987654321";
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "whatsapp_sample.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  useEffect(() => {
    // Auto-split daily limit into quotas
    const split = Math.floor(dailyLimit / 5);
    setQuotas({
        morning: split,
        lunch: split,
        break: split,
        evening: split,
        night: dailyLimit > 500 ? dailyLimit - (split * 4) : split
    });
  }, [dailyLimit]);

  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setImagePreview(URL.createObjectURL(file));
    const formData = new FormData();
    formData.append('image', file);
    try {
      await axios.post('http://localhost:5000/upload-image', formData);
    } catch (err) {
      alert('Error uploading image');
    }
  };

  const handleDeleteContact = async (index) => {
    try {
      await axios.delete(`http://localhost:5000/contact/${index}`);
      const newContacts = [...contacts];
      newContacts.splice(index, 1);
      setContacts(newContacts);
    } catch (err) {
      alert('Error deleting contact');
    }
  };

  const handleClearContacts = async () => {
    if (!window.confirm('Are you sure you want to CLEAR the entire contact list?')) return;
    try {
      await axios.post('http://localhost:5000/clear-contacts');
      setContacts([]);
      setProgress(prev => ({ ...prev, total: 0, current: 0, failedCount: 0 }));
      setLogs(prev => ['🗑️ Entire contact list cleared', ...prev]);
    } catch (err) {
      alert('Error clearing contacts');
    }
  };

  const startSending = async () => {
    if (!messageText) return alert('Enter message text!');
    try {
      await axios.post('http://localhost:5000/start', { 
        text: messageText, 
        dailyLimit,
        quotas,
        testingMode: isTestingMode // SEND TESTING MODE
      });
      setIsSending(true);
    } catch (err) {
      alert('Error starting campaign');
    }
  };

  const handleStop = async () => {
    try {
        await axios.post('http://localhost:5000/stop');
        setIsSending(false);
        setLogs(prev => ['🛑 Stopping automation...', ...prev]);
    } catch (err) {
        alert('Error stopping campaign');
    }
  };

  const handleReset = async () => {
    if (!window.confirm('Reset progress and start from contact #1?')) return;
    try {
        await axios.post('http://localhost:5000/reset');
        setProgress(prev => ({ ...prev, current: 0 }));
        setLogs(prev => ['♻️ Progress reset to contact #1', ...prev]);
    } catch (err) {
        alert('Error resetting progress');
    }
  };

  const handleDownloadFailed = () => {
    window.open('http://localhost:5000/download-failed', '_blank');
  };

  const handleDownloadSuccess = () => {
    window.open('http://localhost:5000/download-success', '_blank');
  };

  const handleSaveCampaign = async () => {
    if (!messageText) return alert('Enter a message first!');
    const name = window.prompt('Enter a name for this campaign:', `Campaign ${new Date().toLocaleDateString()}`);
    if (!name) return;
    try {
        const res = await axios.post('http://localhost:5000/campaign', {
            name,
            text: messageText,
            contacts,
            hasImage: !!imagePreview
        });
        setCampaigns(prev => [...prev, res.data]);
        setLogs(prev => [`💾 Campaign "${name}" saved`, ...prev]);
    } catch (err) {
        alert('Error saving campaign');
    }
  };

  const handleLoadCampaign = async (camp) => {
    if (!window.confirm(`Load campaign "${camp.name}"? This will replace your current contacts and message.`)) return;
    try {
        const res = await axios.post('http://localhost:5000/load-campaign', { id: camp.id });
        setMessageText(res.data.text);
        setContacts(res.data.contacts);
        setLogs(prev => [`📂 Loaded campaign: ${camp.name}`, ...prev]);
    } catch (err) {
        alert('Error loading campaign');
    }
  };

  const handleDownloadActive = () => {
    window.open('http://localhost:5000/download-active', '_blank');
  };

  const handleSaveActiveAsDataset = async () => {
    if (contacts.length === 0) return alert('No contacts to save.');
    const name = window.prompt('Enter name for this list:', `List from ${new Date().toLocaleDateString()}`);
    if (!name) return;
    try {
        await axios.post('http://localhost:5000/save-active-as-dataset', { name });
        setLogs(prev => [`📥 Saved current list to library: ${name}`, ...prev]);
    } catch (err) {
        alert('Error saving list');
    }
  };

  const handleFilterSent = async () => {
    if (!window.confirm('Remove all numbers that have ALREADY been messaged in any past campaign?')) return;
    try {
        const res = await axios.post('http://localhost:5000/filter-sent-contacts');
        alert(`Filters applied! Removed ${res.data.removedCount} previously messaged numbers.`);
    } catch (err) {
        alert('Error filtering contacts');
    }
  };

  const handleAddContact = async () => {
    const name = window.prompt('Enter Name:', 'New Lead');
    const number = window.prompt('Enter Phone Number:');
    if (!number) return;
    try {
        await axios.post('http://localhost:5000/add-contact', { name, number });
    } catch (err) {
        alert('Error adding contact');
    }
  };

  const [selectedDatasets, setSelectedDatasets] = useState([]);

  const toggleDatasetSelection = (id) => {
    setSelectedDatasets(prev => 
        prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleMergeSelected = async () => {
    if (selectedDatasets.length < 2) return alert('Select at least 2 datasets to merge.');
    try {
        await axios.post('http://localhost:5000/merge-datasets', { ids: selectedDatasets });
        setSelectedDatasets([]);
        setLogs(prev => [`🔀 Merged ${selectedDatasets.length} datasets into active list`, ...prev]);
    } catch (err) {
        alert('Error merging datasets');
    }
  };

  const handleDeleteCampaign = async (id) => {
    if (!window.confirm('Delete this saved campaign?')) return;
    try {
        await axios.delete(`http://localhost:5000/campaign/${id}`);
        setCampaigns(prev => prev.filter(c => c.id !== id));
    } catch (err) {
        alert('Error deleting campaign');
    }
  };

  const handleLoadDataset = async (dataset) => {
    if (!window.confirm(`Load all ${dataset.count} contacts from library into active campaign area?`)) return;
    try {
        const res = await axios.post('http://localhost:5000/load-dataset', { id: dataset.id });
        setContacts(res.data.contacts);
        setLogs(prev => [`📂 Loaded contact set: ${dataset.name}`, ...prev]);
    } catch (err) {
        alert('Error loading dataset');
    }
  };

  const handleDeleteDataset = async (id) => {
    if (!window.confirm('Remove this dataset from your master library?')) return;
    try {
        await axios.delete(`http://localhost:5000/dataset/${id}`);
        setDatasets(prev => prev.filter(d => d.id !== id));
    } catch (err) {
        alert('Error deleting dataset');
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    try {
        await axios.post('http://localhost:5000/register', authData);
        alert('Registration successful! Please login.');
        setAuthView('login');
    } catch (err) {
        alert(err.response?.data?.error || 'Registration failed');
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    try {
        const res = await axios.post('http://localhost:5000/login', authData);
        setIsLoggedIn(true);
        setIsAdmin(res.data.isAdmin);
        setUserExpiry(res.data.expiresAt);
        setLogs(prev => [`👋 Welcome back, ${authData.email}${res.data.isAdmin ? ' (Administrator)' : ''}`, ...prev]);
        if (res.data.isAdmin) fetchAdminUsers();
    } catch (err) {
        alert(err.response?.data?.error || 'Login failed');
    }
  };

  const fetchAdminUsers = async () => {
    try {
        const res = await axios.get('http://localhost:5000/admin/users');
        setAdminUsers(res.data);
    } catch (err) {
        console.error('Failed to fetch users', err);
    }
  };

  const handleAdminAction = async (action, data = null) => {
    try {
        if (action === 'delete') {
            if (!window.confirm('Delete this user?')) return;
            await axios.delete(`http://localhost:5000/admin/user/${data}`);
        } else {
            // create or update
            await axios.post('http://localhost:5000/admin/update-user', { ...newUser, action });
            setNewUser({ email: '', password: '', months: '1', isAdmin: false });
        }
        fetchAdminUsers();
    } catch (err) {
        alert(err.response?.data?.error || 'Action failed');
    }
  };

  if (!isLoggedIn) {
      return (
          <div className="container" style={{ 
              display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh',
              background: 'radial-gradient(circle at top right, rgba(37, 211, 102, 0.1), transparent), radial-gradient(circle at bottom left, rgba(52, 183, 241, 0.1), transparent)'
          }}>
              <motion.div 
                initial={{ opacity: 0, scale: 0.9, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                className="glass-card" 
                style={{ 
                    width: '100%', maxWidth: '420px', textAlign: 'center', padding: '48px',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)', border: '1px solid rgba(255,255,255,0.1)'
                }}
              >
                  <div style={{ marginBottom: '32px' }}>
                      <div style={{ 
                          width: '64px', height: '64px', background: 'var(--primary-gradient)', 
                          borderRadius: '16px', margin: '0 auto 16px', display: 'flex', 
                          alignItems: 'center', justifyContent: 'center', boxShadow: '0 10px 20px -5px var(--primary)'
                      }}>
                          <MessageSquare size={32} color="white" />
                      </div>
                      <h1 className="title-gradient" style={{ fontSize: '2rem', marginBottom: '8px', letterSpacing: '-0.02em' }}>
                          SkillSpot Hub
                      </h1>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                          Enterprise WhatsApp Automation
                      </p>
                  </div>
                  
                  <form onSubmit={authView === 'login' ? handleLogin : handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      <div style={{ textAlign: 'left' }}>
                          <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', marginLeft: '4px', marginBottom: '6px', display: 'block' }}>Email Address</label>
                          <input 
                            type="email" 
                            placeholder="name@company.com" 
                            required 
                            style={{ padding: '14px 16px', borderRadius: '12px', background: 'rgba(0,0,0,0.2)' }}
                            value={authData.email}
                            onChange={(e) => setAuthData({...authData, email: e.target.value})}
                          />
                      </div>
                      <div style={{ textAlign: 'left' }}>
                          <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', marginLeft: '4px', marginBottom: '6px', display: 'block' }}>Password</label>
                          <input 
                            type="password" 
                            placeholder="••••••••" 
                            required 
                            style={{ padding: '14px 16px', borderRadius: '12px', background: 'rgba(0,0,0,0.2)' }}
                            value={authData.password}
                            onChange={(e) => setAuthData({...authData, password: e.target.value})}
                          />
                      </div>
                      <button className="btn-primary" style={{ width: '100%', padding: '14px', borderRadius: '12px', marginTop: '8px', fontSize: '1rem', fontWeight: 700 }}>
                          {authView === 'login' ? 'Sign In to Hub' : 'Create Admin Account'}
                      </button>
                  </form>
                  
                  <div style={{ marginTop: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                        {authView === 'login' ? "New client?" : "Returning user?"}
                      </span>
                      <button 
                        onClick={() => setAuthView(authView === 'login' ? 'register' : 'login')}
                        style={{ background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer', textDecoration: 'underline', fontWeight: 600, fontSize: '0.85rem' }}
                      >
                          {authView === 'login' ? 'Register Account' : 'Back to Login'}
                      </button>
                  </div>

                  <div style={{ marginTop: '40px', paddingTop: '30px', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                      <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          Need a License?
                      </p>
                      <a 
                        href="https://wa.me/919074854599" 
                        target="_blank" 
                        style={{ 
                            background: 'rgba(37, 211, 102, 0.1)', color: '#25D366', textDecoration: 'none', 
                            fontSize: '0.85rem', fontWeight: 600, display: 'flex', alignItems: 'center', 
                            justifyContent: 'center', gap: '8px', padding: '12px', borderRadius: '12px', border: '1px solid rgba(37, 211, 102, 0.2)'
                        }}
                      >
                         <Shield size={16} /> Contact Support: +91 9074854599
                      </a>
                  </div>
              </motion.div>
          </div>
      );
  }

  return (
    <div className="container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
            <a href="https://skillspot.in/" target="_blank" style={{ textDecoration: 'none' }}>
                <h1 className="title-gradient" style={{ margin: 0, fontSize: '1.5rem' }}>SkillSpot.in</h1>
            </a>
            {isAdmin && (
                <div style={{ display: 'flex', background: 'rgba(0,0,0,0.2)', padding: '4px', borderRadius: '8px' }}>
                    <button 
                        onClick={() => setView('dashboard')}
                        style={{ 
                            padding: '6px 12px', borderRadius: '6px', border: 'none', cursor: 'pointer',
                            background: view === 'dashboard' ? 'var(--primary)' : 'transparent',
                            color: view === 'dashboard' ? 'white' : 'var(--text-muted)'
                        }}
                    >Dashboard</button>
                    <button 
                        onClick={() => setView('admin')}
                        style={{ 
                            padding: '6px 12px', borderRadius: '6px', border: 'none', cursor: 'pointer',
                            background: view === 'admin' ? 'var(--primary)' : 'transparent',
                            color: view === 'admin' ? 'white' : 'var(--text-muted)'
                        }}
                    >Super Admin</button>
                </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {userExpiry && (
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Expires: {new Date(userExpiry).toLocaleDateString()}
                </div>
            )}
            <button 
                onClick={() => { setIsLoggedIn(false); setIsAdmin(false); setView('dashboard'); }}
                className="btn-outline"
                style={{ padding: '8px', display: 'flex', alignItems: 'center', gap: '4px', borderColor: '#ff6b6b', color: '#ff6b6b' }}
            >
                <LogOut size={16} /> Logout
            </button>
          </div>
      </div>
      {view === 'admin' && isAdmin ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <section className="glass-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
                      <Shield className="text-primary" />
                      <h2>User Management Console</h2>
                  </div>

                  <div className="grid-3" style={{ marginBottom: '32px' }}>
                      <div className="glass-card" style={{ padding: '24px', display: 'flex', alignItems: 'center', gap: '16px', border: '1px solid rgba(255,255,255,0.05)' }}>
                          <div style={{ padding: '12px', borderRadius: '12px', background: 'rgba(37, 211, 102, 0.1)', color: 'var(--primary)' }}>
                              <Users size={24} />
                          </div>
                          <div style={{ textAlign: 'left' }}>
                              <div style={{ fontSize: '1.25rem', fontWeight: 700 }}>{adminUsers.filter(u => !u.isAdmin).length}</div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Active Clients</div>
                          </div>
                      </div>
                      <div className="glass-card" style={{ padding: '24px', display: 'flex', alignItems: 'center', gap: '16px', border: '1px solid rgba(255,255,255,0.05)' }}>
                          <div style={{ padding: '12px', borderRadius: '12px', background: 'rgba(52, 183, 241, 0.1)', color: 'var(--secondary)' }}>
                              <Shield size={24} />
                          </div>
                          <div style={{ textAlign: 'left' }}>
                              <div style={{ fontSize: '1.25rem', fontWeight: 700 }}>{adminUsers.filter(u => u.isAdmin).length}</div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Administrators</div>
                          </div>
                      </div>
                      <div className="glass-card" style={{ padding: '24px', display: 'flex', alignItems: 'center', gap: '16px', border: '1px solid rgba(255,255,255,0.05)' }}>
                          <div style={{ padding: '12px', borderRadius: '12px', background: 'rgba(255, 107, 107, 0.1)', color: '#ff6b6b' }}>
                              <AlertTriangle size={24} />
                          </div>
                          <div style={{ textAlign: 'left' }}>
                              <div style={{ fontSize: '1.25rem', fontWeight: 700 }}>{adminUsers.filter(u => u.expiresAt && new Date(u.expiresAt) < new Date()).length}</div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Expired accounts</div>
                          </div>
                      </div>
                  </div>
                  <div className="grid-2" style={{ marginBottom: '30px' }}>
                      <div className="glass-card" style={{ background: 'rgba(255,255,255,0.02)' }}>
                          <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
                              <UserPlus size={18} /> Add / Renew Client
                          </h3>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                              <input 
                                type="email" placeholder="Client Email" 
                                value={newUser.email} onChange={e => setNewUser({...newUser, email: e.target.value})}
                              />
                              <input 
                                type="password" placeholder="Password (New/Existing)" 
                                value={newUser.password} onChange={e => setNewUser({...newUser, password: e.target.value})}
                              />
                              <div>
                                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Select Duration (Months)</label>
                                  <select 
                                    style={{ width: '100%' }}
                                    value={newUser.months} onChange={e => setNewUser({...newUser, months: e.target.value})}
                                  >
                                      <option value="1">1 Month</option>
                                      <option value="3">3 Months</option>
                                      <option value="6">6 Months</option>
                                      <option value="12">1 Year</option>
                                      <option value="0">Life-time (No expiry)</option>
                                  </select>
                              </div>
                              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', cursor: 'pointer' }}>
                                  <input 
                                    type="checkbox" checked={newUser.isAdmin} 
                                    onChange={e => setNewUser({...newUser, isAdmin: e.target.checked})}
                                  />
                                  Set as Admin
                              </label>
                              <div style={{ display: 'flex', gap: '10px' }}>
                                  <button onClick={() => handleAdminAction('create')} className="btn-primary" style={{ flex: 1 }}>Create</button>
                                  <button onClick={() => handleAdminAction('update')} className="btn-outline" style={{ flex: 1 }}>Renew/Update</button>
                              </div>
                          </div>
                      </div>

                      <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
                          <h3 style={{ marginBottom: '16px', fontSize: '0.9rem' }}>Existing Users ({adminUsers.length})</h3>
                          {adminUsers.map(u => (
                              <div key={u._id} style={{ 
                                  padding: '12px', background: 'rgba(255,255,255,0.03)', borderRadius: '10px', 
                                  border: '1px solid var(--border)', marginBottom: '8px',
                                  display: 'flex', justifyContent: 'space-between', alignItems: 'center'
                              }}>
                                  <div>
                                      <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{u.email}</div>
                                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                          {u.isAdmin ? '👑 Administrator' : `Exp: ${u.expiresAt ? new Date(u.expiresAt).toLocaleDateString() : 'Never'}`}
                                          {u.lastLogin && ` • Last login: ${new Date(u.lastLogin).toLocaleString()}`}
                                      </div>
                                  </div>
                                  <div style={{ display: 'flex', gap: '8px' }}>
                                      <button 
                                        onClick={() => setNewUser({ email: u.email, password: '', months: '1', isAdmin: u.isAdmin })}
                                        style={{ background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer' }}
                                      >
                                          <Edit size={16} />
                                      </button>
                                      <button 
                                        onClick={() => handleAdminAction('delete', u._id)}
                                        style={{ background: 'none', border: 'none', color: '#ff6b6b', cursor: 'pointer' }}
                                      >
                                          <Trash2 size={16} />
                                      </button>
                                  </div>
                              </div>
                          ))}
                      </div>
                  </div>
              </section>
          </motion.div>
      ) : (
          <>
            <motion.div 
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                className="header-section"
                style={{ textAlign: 'center' }}
            >
                <h1 className="title-gradient" style={{ fontSize: '2.5rem' }}>WhatsApp Automation Hub</h1>
                <div className={`status-badge ${status === 'Connected' ? 'ready' : 'waiting'}`}>
                <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'currentColor' }} className={status !== 'Connected' ? 'pulse' : ''} />
                {status}
                </div>
            </motion.div>

            {/* 1. WHATSAPP LINKING */}
            <motion.section 
                className="glass-card"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.1 }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                <QrCode className="text-secondary" />
                <h2>WhatsApp Connectivity</h2>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}>
                {qr ? (
                    <div style={{ background: 'white', padding: '16px', borderRadius: '12px' }}>
                    <img src={qr} alt="QR Code" style={{ width: 220, height: 220 }} />
                    </div>
                ) : status === 'Connected' ? (
                    <div style={{ textAlign: 'center', padding: '40px', border: '1px dashed var(--primary)', borderRadius: '16px', width: '100%' }}>
                    <CheckCircle size={48} className="text-primary" style={{ marginBottom: 12, color: 'var(--primary)' }} />
                    <p style={{ fontWeight: 600 }}>Your WhatsApp account is linked and ready.</p>
                    </div>
                ) : (
                    <div className="pulse" style={{ color: 'var(--text-muted)' }}>Generating QR connection secure link...</div>
                )}
                </div>
            </motion.section>

            {/* 2. CONTACT UPLOAD */}
            <motion.section 
                className="glass-card"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.2 }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                <Users className="text-secondary" />
                <h2>Clients & Contacts</h2>
                </div>
                <div className="grid-2">
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Upload your client list (CSV with 'name' and 'number' columns).</p>
                    <div style={{ display: 'flex', gap: '8px' }}>
                    <div style={{ position: 'relative', flex: 1 }}>
                        <input 
                        type="file" 
                        accept=".csv" 
                        onChange={handleCsvUpload} 
                        style={{ opacity: 0, position: 'absolute', width: '100%', height: '100%', cursor: 'pointer' }}
                        />
                        <button className="btn-outline" style={{ width: '100%' }}>
                        <FileSpreadsheet size={18} /> Select CSV File
                        </button>
                    </div>
                    <button 
                        className="btn-outline" 
                        onClick={downloadSampleCsv}
                        title="Download Sample CSV Template"
                    >
                        Sample
                    </button>
                    </div>
                </div>
                <div style={{ background: 'rgba(0,0,0,0.2)', padding: '16px', borderRadius: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Loaded Data</span>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                            <span style={{ fontSize: '0.9rem', fontWeight: 700 }}>{contacts.length} Contacts</span>
                            {contacts.length > 0 && (
                                <button 
                                    onClick={handleClearContacts}
                                    style={{ background: 'none', border: 'none', color: '#ff6b6b', fontSize: '0.7rem', cursor: 'pointer', textDecoration: 'underline' }}
                                >
                                    Clear All
                                </button>
                            )}
                        </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
                        <button 
                            onClick={handleAddContact}
                            className="btn-outline" 
                            style={{ padding: '4px 8px', fontSize: '0.7rem', height: 'auto', display: 'flex', alignItems: 'center', gap: '4px' }}
                        >
                            <UserPlus size={12} /> Add
                        </button>
                        {contacts.length > 0 && (
                            <div style={{ display: 'flex', gap: '10px', width: '100%' }}>
                                <button 
                                    onClick={handleDownloadActive}
                                    className="btn-primary" 
                                    style={{ flex: 1, padding: '12px', background: 'linear-gradient(135deg, #3498db, #2980b9)', boxShadow: '0 4px 15px rgba(52, 152, 219, 0.3)' }}
                                >
                                    <Database size={18} /> Download Left Contacts
                                </button>
                                <button 
                                    onClick={handleSaveActiveAsDataset}
                                    className="btn-primary" 
                                    style={{ flex: 1, padding: '12px', background: 'linear-gradient(135deg, #2ecc71, #27ae60)', boxShadow: '0 4px 15px rgba(46, 204, 113, 0.3)' }}
                                >
                                    <Save size={18} /> Save as New List
                                </button>
                            </div>
                        )}
                        {contacts.length > 0 && (
                            <button 
                                onClick={handleFilterSent}
                                className="btn-outline" 
                                style={{ width: '100%', marginTop: '4px', borderColor: '#f39c12', color: '#f39c12', fontWeight: 600 }}
                            >
                                <Trash2 size={16} /> Remove Numbers Already Sent In Past Campaigns
                            </button>
                        )}
                        <button 
                            onClick={handleAddContact}
                            className="btn-outline" 
                            style={{ width: '100%', marginTop: '4px', opacity: 0.8 }}
                        >
                            <UserPlus size={16} /> Manually Add Single Number
                        </button>
                    </div>
                    <div style={{ maxHeight: '100px', overflowY: 'auto', fontSize: '0.8rem' }}>
                        {contacts.length > 0 ? contacts.slice(0, 5).map((c, i) => (
                            <div key={i} style={{ padding: '6px 0', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span>{c.name} - {c.number}</span>
                                <Trash2 
                                size={14} 
                                className="text-muted" 
                                style={{ cursor: 'pointer', color: '#ff6b6b' }} 
                                onClick={() => handleDeleteContact(i)}
                                />
                            </div>
                        )) : <span style={{ color: 'var(--text-muted)' }}>No contacts loaded yet</span>}
                        {contacts.length > 5 && <div style={{ opacity: 0.5, marginTop: 4 }}>... + {contacts.length - 5} more</div>}
                    </div>
                </div>

                {/* 2B. CONTACT SET LIBRARY (Master Inventory) */}
                <div style={{ marginTop: '24px', padding: '16px', background: 'rgba(255,255,255,0.03)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                    <h3 style={{ fontSize: '0.9rem', marginBottom: '12px', color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Database size={16} /> Contact Library (Master Lists)
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {selectedDatasets.length > 1 && (
                            <button 
                                onClick={handleMergeSelected}
                                className="btn-primary" 
                                style={{ padding: '10px', background: 'var(--primary)', marginBottom: '8px' }}
                            >
                                <Database size={16} /> Merge {selectedDatasets.length} Selected Lists
                            </button>
                        )}
                        {datasets.length === 0 ? (
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>No datasets saved yet. Upload a CSV to add to your library.</div>
                        ) : datasets.map(d => (
                            <div key={d.id} style={{ 
                                display: 'flex', justifyContent: 'space-between', alignItems: 'center', 
                                padding: '8px 12px', background: selectedDatasets.includes(d.id) ? 'rgba(37, 211, 102, 0.1)' : 'rgba(0,0,0,0.1)', 
                                borderRadius: '8px', border: selectedDatasets.includes(d.id) ? '1px solid var(--primary)' : '1px solid transparent'
                            }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', overflow: 'hidden' }}>
                                    <input 
                                        type="checkbox" 
                                        checked={selectedDatasets.includes(d.id)} 
                                        onChange={() => toggleDatasetSelection(d.id)}
                                        style={{ width: '16px', height: '16px' }}
                                    />
                                    <div style={{ overflow: 'hidden' }}>
                                        <div style={{ fontSize: '0.8rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.name}</div>
                                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{d.count} Contacts • {new Date(d.createdAt).toLocaleDateString()}</div>
                                    </div>
                                </div>
                                <div style={{ display: 'flex', gap: '8px', marginLeft: 12 }}>
                                    <button 
                                        onClick={() => handleLoadDataset(d)}
                                        className="btn-outline" 
                                        style={{ padding: '4px 8px', fontSize: '0.7rem', height: 'auto', flex: 'none', whiteSpace: 'nowrap' }}
                                        title="Copy to Active Campaign"
                                    >Load</button>
                                    <button 
                                        onClick={() => handleDeleteDataset(d.id)}
                                        style={{ background: 'none', border: 'none', color: '#ff6b6b', cursor: 'pointer', flex: 'none' }}
                                    ><Trash2 size={14} /></button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
                </div>
            </motion.section>

            {/* 3. MESSAGE COMPOSITION */}
            <motion.section 
                className="glass-card"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.3 }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                <MessageSquare className="text-secondary" />
                <h2>Compose Message</h2>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <div>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block', marginBottom: 8 }}>
                    Use <code>{`{name}`}</code> to personalize your message.
                    </label>
                    <textarea 
                    placeholder="Write your message here... Hello {name}, how are you today?"
                    style={{ minHeight: '120px', resize: 'vertical' }}
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: '12px', marginTop: '12px', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                    <span>Total: {progress.total}</span>
                    <span>Pending: {Math.max(0, progress.total - progress.current)}</span>
                    <span style={{ color: progress.hourlySent >= 40 ? '#ff6b6b' : 'var(--primary)', fontWeight: progress.hourlySent >= 40 ? 'bold' : 'normal' }}>
                        Hourly: {progress.hourlySent || 0}/40
                    </span>
                    <span>Failed: <span style={{ color: '#ff6b6b' }}>{progress.failedCount || 0}</span></span>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {progress.failedCount > 0 && (
                            <button 
                            className="btn-outline" 
                            onClick={handleDownloadFailed}
                            style={{ marginTop: '12px', fontSize: '0.8rem', padding: '4px 8px', borderColor: '#ff6b6b', color: '#ff6b6b' }}
                            >
                            Download {progress.failedCount} Failed Numbers
                            </button>
                        )}
                        {progress.sentToday > 0 && (
                            <button 
                            className="btn-outline" 
                            onClick={handleDownloadSuccess}
                            style={{ marginTop: '12px', fontSize: '0.8rem', padding: '4px 8px', borderColor: '#40c057', color: '#40c057' }}
                            >
                            Download Success History
                            </button>
                        )}
                        <button 
                        className="btn-outline" 
                        onClick={handleSaveCampaign}
                        style={{ marginTop: '12px', fontSize: '0.8rem', padding: '4px 8px', borderColor: 'var(--secondary)', color: 'var(--secondary)' }}
                        >
                        <Save size={14} /> Save Current Campaign
                    </button>
                </div>
                </div>
                
                <div className="grid-2">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Attach Media (Optional)</label>
                        <div style={{ position: 'relative' }}>
                            <input 
                                type="file" 
                                accept="image/*" 
                                onChange={handleImageUpload} 
                                style={{ opacity: 0, position: 'absolute', width: '100%', height: '100%', cursor: 'pointer' }}
                            />
                            <button className="btn-outline" style={{ width: '100%' }}>
                                <ImageIcon size={18} /> Upload Image
                            </button>
                        </div>
                    </div>
                    {imagePreview && (
                        <div style={{ position: 'relative', height: '100px', borderRadius: '12px', overflow: 'hidden' }}>
                            <img src={imagePreview} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="Preview" />
                            <button 
                                onClick={() => setImagePreview(null)}
                                style={{ position: 'absolute', top: 4, right: 4, padding: '4px', background: 'rgba(0,0,0,0.5)' }}
                            >✕</button>
                        </div>
                    )}
                </div>
                </div>
            </motion.section>

            {/* 4. SCHEDULER & LIMITS */}
            <motion.section 
                className="glass-card"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.4 }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                <Clock className="text-secondary" />
                <h2>Smart Scheduler</h2>
                </div>

                {/* NEW TESTING MODE TOGGLE */}
                <div style={{ 
                    marginBottom: '24px', padding: '16px', borderRadius: '12px', background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'space-between'
                }}>
                    <div>
                        <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--primary)' }}>⚡ Fast-Track Testing Mode</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Disable human-like delays for quick testing only.</div>
                    </div>
                    <label className="switch" style={{ position: 'relative', display: 'inline-block', width: '48px', height: '24px' }}>
                        <input 
                            type="checkbox" 
                            checked={isTestingMode} 
                            onChange={(e) => setIsTestingMode(e.target.checked)}
                            style={{ opacity: 0, width: 0, height: 0 }}
                        />
                        <span style={{ 
                            position: 'absolute', cursor: 'pointer', top: 0, left: 0, right: 0, bottom: 0,
                            background: isTestingMode ? 'var(--primary)' : '#ccc', transition: '.4s', borderRadius: '24px'
                        }}>
                            <span style={{
                                position: 'absolute', content: '""', height: '18px', width: '18px', left: isTestingMode ? '26px' : '4px',
                                bottom: '3px', background: 'white', transition: '.4s', borderRadius: '50%'
                            }}></span>
                        </span>
                    </label>
                </div>
                <div className="grid-2">
                <div>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block', marginBottom: 8 }}>Daily Messaging Limit</label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                        <select 
                            style={{ flex: 2 }}
                            value={dailyLimit} 
                            onChange={(e) => setDailyLimit(Number(e.target.value))}
                        >
                            <option value={50}>50 Messages / Day (Safest)</option>
                            <option value={100}>100 Messages / Day (Safe)</option>
                            <option value={150}>150 Messages / Day</option>
                            <option value={300}>300 Messages / Day (Recommended)</option>
                            <option value={500}>500 Messages / Day</option>
                            <option value={1000}>1,000 Messages / Day</option>
                            <option value={3333}>Monthly Plan (1 Lakh/mo) ~3.3k/day</option>
                        </select>
                        <input 
                            type="number" 
                            placeholder="Custom"
                            value={dailyLimit}
                            onChange={(e) => setDailyLimit(Number(e.target.value))}
                            style={{ flex: 1, padding: '10px', fontSize: '0.9rem' }}
                            title="Enter custom daily limit"
                        />
                    </div>
                </div>
                </div>

                <div style={{ marginTop: 24, padding: '16px', background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                    <h3 style={{ fontSize: '0.9rem', marginBottom: 12 }}>Time-Slot Quotas (Pattern)</h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '12px' }}>
                        {Object.keys(quotas).map(slot => (
                            <div key={slot}>
                                <label style={{ fontSize: '0.75rem', textTransform: 'capitalize', display: 'block', marginBottom: 4 }}>{slot}</label>
                                <input 
                                    type="number" 
                                    value={quotas[slot]} 
                                    onChange={(e) => setQuotas({...quotas, [slot]: Number(e.target.value)})}
                                    style={{ padding: '8px', fontSize: '0.8rem' }}
                                />
                            </div>
                        ))}
                    </div>
                </div>
                <div style={{ height: 10, background: 'rgba(0,0,0,0.3)', borderRadius: 5, overflow: 'hidden' }}>
                    <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: `${progress.total > 0 ? (progress.current / progress.total) * 100 : 0}%` }}
                    style={{ height: '100%', background: 'linear-gradient(90deg, #25D366, #34B7F1)' }}
                    />
                </div>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 8 }}>
                    Today: {progress.sentToday} / {dailyLimit} messages sent.
                </p>
            </motion.section>

            <div style={{ width: '100%', marginTop: 20, display: 'flex', gap: '12px' }}>
                {isSending ? (
                <button onClick={handleStop} className="btn-primary" style={{ flex: 3, padding: '18px', background: '#ef4444' }}>
                    <Pause size={24} /> PAUSE MESSAGING CAMPAIGN
                </button>
                ) : (
                <button onClick={startSending} className="btn-primary" style={{ flex: 3, padding: '18px' }} disabled={status !== 'Connected'}>
                    <Play size={24} /> START BULK AUTOMATION
                </button>
                )}
                <button 
                onClick={handleReset} 
                className="btn-outline" 
                style={{ flex: 1, padding: '18px', borderColor: '#ffb703', color: '#ffb703' }}
                disabled={isSending}
                title="Reset progress to contact #1"
                >
                RESET
                </button>
            </div>

            {/* LOGS */}
            <div style={{ width: '100%', marginTop: 30, background: 'rgba(0,0,0,0.2)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border)' }}>
                <h3 style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginBottom: 12 }}>Activity Logs</h3>
                <div style={{ height: '150px', overflowY: 'auto', fontSize: '0.8rem', display: 'flex', flexDirection: 'column-reverse' }}>
                    {logs.map((log, i) => (
                        <div key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', padding: '6px 0' }}>
                        {log}
                        </div>
                    ))}
                    {logs.length === 0 && <span style={{ color: 'var(--text-muted)' }}>Logs will appear here...</span>}
                </div>
            </div>

            {/* 5. SAVED CAMPAIGNS */}
            <motion.section 
                className="glass-card"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                style={{ marginTop: '30px' }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                <FolderOpen className="text-secondary" />
                <h2>Saved Campaigns</h2>
                </div>
                <div style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', display: 'grid', gap: '16px' }}>
                    {campaigns.length > 0 ? campaigns.map(camp => (
                        <div key={camp.id} style={{ background: 'rgba(255,255,255,0.03)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border)' }}>
                            <h3 style={{ fontSize: '1rem', marginBottom: '4px' }}>{camp.name}</h3>
                            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '12px' }}>
                                {camp.contactCount} Contacts • {new Date(camp.createdAt).toLocaleDateString()}
                            </p>
                            <div style={{ display: 'flex', gap: '8px' }}>
                                <button 
                                className="btn-outline" 
                                style={{ flex: 1, fontSize: '0.7rem', padding: '6px' }}
                                onClick={() => handleLoadCampaign(camp)}
                                >
                                    LOAD / EDIT
                                </button>
                                <button 
                                className="btn-outline" 
                                style={{ borderColor: '#ff6b6b', color: '#ff6b6b', padding: '6px' }}
                                onClick={() => handleDeleteCampaign(camp.id)}
                                >
                                    <Trash2 size={14} />
                                </button>
                            </div>
                        </div>
                    )) : <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>No campaigns saved yet.</p>}
                </div>
            </motion.section>
          </>
      )}
    </div>
  );
}
